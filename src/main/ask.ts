// Ask from the chat window: runs `claude -p` with the question on stdin (SPEC 5-5).
import { type ChildProcess, execSync, spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { paths } from '@shared/paths';
import type { AskResult, OpenGeneralResult } from '@shared/types';
import { app, clipboard, shell } from 'electron';
import { listSessions, rememberSession } from './transcript';

export const NOT_FOUND = '"claude" 명령을 찾지 못했어요. 터미널에서 claude 가 실행되는지 확인해 주세요.';
const TIMEOUT_MS = 5 * 60_000;

// ---------- pure: arguments ----------
export interface AskSessions {
  /** pet conversation (a fork of `base`, or a fresh one) */
  code: string | null;
  /** terminal session the pet conversation was forked from */
  base: string | null;
  /** when that terminal conversation was last written, at fork time; a newer time means it moved on, so fork again */
  baseTs: number | null;
}

export const safe = (id: string | null): id is string => typeof id === 'string' && /^[\w-]+$/.test(id);

/**
 * Fixed command-line arguments + working folder. Takes no question on purpose:
 * the question only ever goes through stdin.
 * `newId`: id for a conversation this run creates, known up front so even a cancelled one can be hidden.
 */
export function buildAsk(
  req: { base: { id: string; cwd: string; ts: number } | null },
  s: AskSessions,
  env: { home: string; exists: (p: string) => boolean; newId: string },
): { args: string[]; cwd: string; sessions: AskSessions } {
  const args = ['-p', '--output-format', 'json'];
  const base = req.base && safe(req.base.id) ? req.base : null;
  if (!base) {
    // no terminal conversation: a separate chat in the home folder (leaving a fork starts over)
    const next = s.base ? { code: null, base: null, baseTs: null } : s;
    if (safe(next.code)) args.push('--resume', next.code);
    else args.push('--session-id', env.newId);
    return { args, cwd: env.home, sessions: next };
  }
  // the fork is a snapshot: re-fork when the terminal conversation changed or moved on
  const same = s.base === base.id && s.baseTs === base.ts;
  const next = same ? s : { code: null, base: base.id, baseTs: base.ts };
  if (safe(next.code)) args.push('--resume', next.code);
  else args.push('--resume', base.id, '--fork-session', '--session-id', env.newId);
  // conversations are stored per folder, so resume from the terminal's folder
  return { args, cwd: base.cwd && env.exists(base.cwd) ? base.cwd : env.home, sessions: next };
}

/** Windows runs through the shell (claude.cmd); only our own fixed strings are on this line. */
export const windowsCommand = (args: string[]): string =>
  `claude ${args.map((a) => (!a || /[\s"']/.test(a) ? `"${a.replace(/"/g, '')}"` : a)).join(' ')}`;

// ---------- pure: output ----------
export function parseAskOutput(
  out: string,
  err: string,
  code: number | null,
): { result: AskResult; sessionId?: string } {
  const line = out
    .trim()
    .split('\n')
    .reverse()
    .find((l) => l.trim().startsWith('{'));
  if (line) {
    try {
      const j = JSON.parse(line) as {
        result?: unknown;
        session_id?: unknown;
        total_cost_usd?: unknown;
        is_error?: unknown;
        subtype?: unknown;
      };
      const sessionId = typeof j.session_id === 'string' ? j.session_id : undefined;
      if (j.is_error) {
        return { result: { ok: false, error: String(j.result || j.subtype || '에러가 났어요') }, sessionId };
      }
      const cost = typeof j.total_cost_usd === 'number' ? j.total_cost_usd : undefined;
      return { result: { ok: true, text: String(j.result ?? '').trim(), cost }, sessionId };
    } catch {
      // fall through to plain text
    }
  }
  const msg = (err || out).trim();
  if (code !== 0 && /not recognized|command not found/.test(msg)) return { result: { ok: false, error: NOT_FOUND } };
  if (code === 0 && out.trim()) return { result: { ok: true, text: out.trim() } };
  return { result: { ok: false, error: msg.slice(0, 400) || `종료 코드 ${code}` } };
}

// ---------- running ----------
export const spawnClaude = (args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess =>
  process.platform === 'win32'
    ? spawn(windowsCommand(args), { cwd, shell: true, windowsHide: true, env })
    : spawn('claude', args, { cwd, env });

/** cmd's own "not found" is in the system language and code page, so it can't be matched. */
export const claudeMissing = (code: number | null): boolean =>
  code !== 0 && process.platform === 'win32' && spawnSync('where', ['claude']).status === 1;

export function killTree(p: ChildProcess): void {
  if (process.platform === 'win32') {
    try {
      execSync(`taskkill /pid ${p.pid} /T /F`, { stdio: 'ignore' });
    } catch {
      // already gone
    }
  } else {
    p.kill('SIGTERM');
  }
}

let sessions: AskSessions = { code: null, base: null, baseTs: null };
let proc: (ChildProcess & { cancelled?: boolean }) | null = null;

/** Sends `input` through stdin, waits for the end and gives everything it printed. */
export function collect(
  p: ChildProcess,
  input: string,
  ms: number,
): Promise<{ out: string; err: string; code: number | null; timedOut: boolean; error?: NodeJS.ErrnoException }> {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    let timedOut = false;
    const killer = setTimeout(() => {
      timedOut = true;
      killTree(p);
    }, ms);
    const end = (code: number | null, error?: NodeJS.ErrnoException) => {
      clearTimeout(killer);
      resolve({ out, err, code, timedOut, error });
    };
    p.stdout?.setEncoding('utf8'); // a chunk can end in the middle of a Korean letter
    p.stderr?.setEncoding('utf8');
    p.stdout?.on('data', (d) => {
      out += d;
    });
    p.stderr?.on('data', (d) => {
      err += d;
    });
    p.on('error', (e) => end(null, e));
    p.on('close', (code) => end(code));
    p.stdin?.on('error', () => {}); // process may exit before reading stdin
    p.stdin?.end(input);
  });
}

export async function ask(question: string, forkFrom: string | null): Promise<AskResult> {
  if (proc) return { ok: false, error: '아직 이전 질문에 답하는 중이에요' };
  const found = forkFrom && safe(forkFrom) ? listSessions().find((x) => x.id === forkFrom) : undefined;
  // file time, not the session's ts: that one also moves on signals that add nothing to the conversation
  const base = found
    ? { ...found, ts: statSync(found.transcript, { throwIfNoEntry: false })?.mtimeMs ?? found.ts }
    : null;
  const newId = randomUUID();
  const built = buildAsk({ base }, sessions, { home: homedir(), exists: existsSync, newId });
  sessions = built.sessions;
  if (built.args.includes(newId)) rememberSession(newId, paths.petSessions());

  const env = { ...process.env, BIG_STAR_PET_ASK: '1' }; // our hook ignores these runs
  const p: ChildProcess & { cancelled?: boolean } = spawnClaude(built.args, built.cwd, env);
  proc = p;

  const { out, err, code, timedOut, error } = await collect(p, question, TIMEOUT_MS);
  proc = null;
  if (error) return { ok: false, error: error.code === 'ENOENT' ? NOT_FOUND : String(error.message || error) };
  if (timedOut) return { ok: false, error: '5분이 넘어서 멈췄어요' };
  if (p.cancelled) return { ok: false, error: '취소했어요' };
  const { result, sessionId } = parseAskOutput(out, err, code);
  if (sessionId) {
    sessions = { ...sessions, code: sessionId };
    rememberSession(sessionId, paths.petSessions());
  } else if (claudeMissing(code)) return { ok: false, error: NOT_FOUND };
  return result;
}

export function cancelAsk(): void {
  if (!proc) return;
  proc.cancelled = true;
  killTree(proc);
}

// ---------- Claude app / web ----------
function hasDesktopApp(): boolean {
  try {
    return !!app.getApplicationNameForProtocol('claude://');
  } catch {
    return false;
  }
}

/** Open a new Claude chat (desktop app if installed, else the web) with the question filled in. */
export async function openGeneral(question: string): Promise<OpenGeneralResult> {
  const q = question.trim();
  if (q) clipboard.writeText(q); // backup: paste it if the box comes up empty
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  const desktop = hasDesktopApp();
  try {
    await shell.openExternal(desktop ? `claude://claude.ai/new${qs}` : `https://claude.ai/new${qs}`);
    return { ok: true, where: desktop ? 'Claude 앱' : '웹 브라우저' };
  } catch (e) {
    if (!desktop) return { ok: false, error: String((e as Error).message || e) };
    await shell.openExternal(`https://claude.ai/new${qs}`);
    return { ok: true, where: '웹 브라우저' };
  }
}

// ---------- PATH ----------
/** Apps started from a shortcut / Finder don't get the terminal PATH: add where `claude` usually lives. */
export function fixPath(): void {
  const sep = process.platform === 'win32' ? ';' : ':';
  const home = homedir();
  const extra: string[] = [];
  if (process.platform === 'win32') {
    extra.push(join(home, '.local', 'bin'), join(process.env.APPDATA ?? '', 'npm'));
  } else {
    try {
      const sh = process.env.SHELL || '/bin/zsh';
      const p = execSync(`${sh} -ilc 'printf "%s" "$PATH"'`, { timeout: 3000, encoding: 'utf8' });
      if (p) extra.push(...p.split(':'));
    } catch {
      // keep the defaults below
    }
    extra.push(
      join(home, '.local', 'bin'),
      join(home, '.claude', 'local'),
      '/opt/homebrew/bin',
      '/usr/local/bin',
      join(home, '.npm-global', 'bin'),
    );
  }
  const cur = (process.env.PATH ?? '').split(sep);
  process.env.PATH = [...new Set([...cur, ...extra].filter(Boolean))].join(sep);
}
