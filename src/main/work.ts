// Work started from the pet: a normal Claude Code session without a terminal (SPEC 5-9).
// Our hooks run in it as usual, so states come from there and the chat window shows its conversation file.
// Permission requests come to us instead of a terminal: their card waits until it is answered.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { paths } from '@shared/paths';
import { addRequest, hasRequest, readAnswer, removeRequest } from '@shared/requests';
import type { PermissionCard, WorkResult } from '@shared/types';
import type { HookInput } from '../hook/decide';
import { base } from '../hook/messages';
import { makeCard, toDecision } from '../hook/permission';
import { claudeMissing, killTree, NOT_FOUND, safe, spawnClaude } from './ask';
import { claudeConnected } from './hooks';
import { listSessions, rememberSession } from './transcript';

const ARGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
const HOST = ['--permission-prompt-tool', 'stdio'];

const running = new Map<string, ChildProcess & { cancelled?: boolean }>();
export const workRunning = (id: string): boolean => running.has(id);

const userMessage = (text: string): string =>
  `${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`;

interface Ask {
  requestId: string;
  call: HookInput;
  card: PermissionCard;
}

/** Reads Claude's output line by line, shows a card for each permission request and `write`s the answer back. */
export function createHost(session: string, project: string, write: (line: string) => void, onResult: () => void) {
  const asks = new Map<string, Ask>();
  let rest = '';
  let result: WorkResult | null = null;

  const drop = (a: Ask): void => {
    asks.delete(a.requestId);
    try {
      removeRequest(a.card.id);
    } catch {
      // locked: gone at the latest when the app restarts
    }
  };
  const onLine = (l: string): void => {
    let j: {
      type?: string;
      request_id?: string;
      request?: {
        subtype?: string;
        tool_name?: string;
        input?: Record<string, unknown>;
        permission_suggestions?: unknown;
      };
      is_error?: boolean;
      result?: unknown;
      subtype?: string;
    } | null;
    try {
      j = JSON.parse(l);
    } catch {
      return;
    }
    const requestId = j?.request_id ?? '';
    const r = j?.request;
    if (j?.type === 'control_request' && r?.subtype === 'can_use_tool') {
      const call: HookInput = {
        session_id: session,
        tool_name: r.tool_name,
        tool_input: r.input ?? {},
        permission_suggestions: r.permission_suggestions,
      };
      const card = { ...makeCard(call, project, randomUUID(), Date.now()), work: true };
      asks.set(requestId, { requestId, call, card });
    } else if (j?.type === 'control_cancel_request') {
      const a = asks.get(requestId);
      if (a) drop(a);
    } else if (j?.type === 'result') {
      result = j.is_error ? { ok: false, error: String(j.result || j.subtype || '에러가 났어요') } : { ok: true };
      onResult();
    }
  };

  return {
    feed(chunk: string): void {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      lines.forEach(onLine);
    },
    tick(): void {
      for (const a of asks.values()) {
        try {
          const answer = readAnswer(a.card.id);
          // also puts it back when an identical parallel call cleared it: Claude is still waiting
          if (!answer && !hasRequest(a.card.id)) addRequest(a.card);
          if (!answer) continue;
          const response = { updatedInput: a.call.tool_input, ...toDecision(answer, a.call) };
          write(
            `${JSON.stringify({
              type: 'control_response',
              response: { subtype: 'success', request_id: a.requestId, response },
            })}\n`,
          );
          drop(a);
        } catch {
          // locked file: next tick
        }
      }
    },
    close(): void {
      for (const a of asks.values()) drop(a);
    },
    result: () => result,
  };
}

/** One turn. Resolves when Claude is done with it. */
function run(id: string, cwd: string, idArgs: string[], text: string): Promise<WorkResult> {
  const env = { ...process.env };
  delete env.BIG_STAR_PET_ASK; // unlike a chat question, the pet reacts to this one
  env.BIG_STAR_PET_WORK = '1'; // the hook leaves permission requests to us
  const p: ChildProcess & { cancelled?: boolean } = spawnClaude([...ARGS, ...HOST, ...idArgs], cwd, env);
  running.set(id, p);
  return new Promise((resolve) => {
    let err = '';
    const host = createHost(
      id,
      base(cwd),
      (l) => p.stdin?.write(l),
      () => p.stdin?.end(),
    );
    const timer = setInterval(host.tick, 200);
    const finish = (r: WorkResult) => {
      clearInterval(timer);
      host.close();
      running.delete(id);
      resolve(r);
    };
    p.stdout?.setEncoding('utf8').on('data', host.feed);
    p.stderr?.setEncoding('utf8').on('data', (d: string) => {
      err = (err + d).slice(-2000);
    });
    p.on('error', (e: NodeJS.ErrnoException) =>
      finish({ ok: false, error: e.code === 'ENOENT' ? NOT_FOUND : String(e.message || e) }),
    );
    p.on('close', (code) => {
      if (p.cancelled) return finish({ ok: false, error: '멈췄어요' });
      if (host.result()) return finish(host.result() as WorkResult);
      finish({ ok: false, error: claudeMissing(code) ? NOT_FOUND : err.trim().slice(-400) || `종료 코드 ${code}` });
    });
    p.stdin?.on('error', () => {}); // process may exit before reading stdin
    p.stdin?.write(userMessage(text));
  });
}

type OnEnd = (id: string, r: WorkResult) => void;

/** Resolves once the new conversation can be shown; `onEnd` comes when the work is over. */
export async function startWork(cwd: string, text: string, onEnd: OnEnd): Promise<WorkResult> {
  if (!text.trim()) return { ok: false, error: '시킬 일을 적어 주세요' };
  if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, error: '폴더를 찾지 못했어요' };
  // without our hooks nobody could answer permission requests
  if (!claudeConnected())
    return { ok: false, error: '먼저 펫 메뉴 `설정 > Claude Code 연결`을 켜 주세요 (개발 실행은 pnpm run setup)' };
  const id = randomUUID();
  rememberSession(id, paths.workSessions());
  const ended = run(id, cwd, ['--session-id', id], text);
  void ended.then((r) => onEnd(id, r));
  for (;;) {
    if (listSessions().some((s) => s.id === id)) return { ok: true, id };
    const r = await Promise.race([ended, new Promise<null>((next) => setTimeout(() => next(null), 200))]);
    if (r) return r.ok ? { ok: true, id } : r;
  }
}

/** The next turn of a conversation the pet started. */
export function sendWork(id: string, text: string, onEnd: OnEnd): WorkResult {
  const s = safe(id) ? listSessions().find((x) => x.id === id && x.work) : undefined;
  if (!s) return { ok: false, error: '펫에서 시작한 작업이 아니에요' };
  if (running.has(id)) return { ok: false, error: '아직 작업 중이에요' };
  if (!statSync(s.cwd, { throwIfNoEntry: false })?.isDirectory()) return { ok: false, error: '폴더를 찾지 못했어요' };
  void run(id, s.cwd, ['--resume', id], text).then((r) => onEnd(id, r));
  return { ok: true, id };
}

export function stopWork(id: string): void {
  const p = running.get(id);
  if (!p) return;
  p.cancelled = true;
  killTree(p);
}

export function stopAllWork(): void {
  for (const id of running.keys()) stopWork(id);
}
