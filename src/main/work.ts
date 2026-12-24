// Work started from the pet: a normal Claude Code session without a terminal (SPEC 5-9).
// Our hooks run in it as usual, so states and cards come from there and the chat window shows its conversation file.
import type { ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { statSync } from 'node:fs';
import { paths } from '@shared/paths';
import { listRequests } from '@shared/requests';
import type { WorkResult } from '@shared/types';
import { claudeMissing, killTree, NOT_FOUND, safe, spawnClaude } from './ask';
import { claudeConnected } from './hooks';
import { listSessions, rememberSession } from './transcript';

const ARGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];
const HOST = ['--permission-prompt-tool', 'stdio'];
const NO_CARD_MS = 5000;

const running = new Map<string, ChildProcess & { cancelled?: boolean }>();
export const workRunning = (id: string): boolean => running.has(id);

const userMessage = (text: string): string =>
  `${JSON.stringify({ type: 'user', message: { role: 'user', content: text } })}\n`;
const denyMessage = (requestId: string): string =>
  `${JSON.stringify({
    type: 'control_response',
    response: {
      subtype: 'success',
      request_id: requestId,
      response: { behavior: 'deny', message: 'The user did not answer this permission request.' },
    },
  })}\n`;

/** Claude's output, line by line. `write` answers it; `hasCard`: is a card for this session still open? */
export function createHost(write: (line: string) => void, hasCard: () => boolean, onResult: () => void) {
  const asks = new Map<string, number>(); // permission request → when a card was last seen
  let rest = '';
  let result: WorkResult | null = null;
  return {
    feed(chunk: string): void {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop() ?? '';
      for (const l of lines) {
        let j: {
          type?: string;
          request_id?: string;
          request?: { subtype?: string };
          is_error?: boolean;
          result?: unknown;
          subtype?: string;
        } | null;
        try {
          j = JSON.parse(l);
        } catch {
          continue;
        }
        const id = j?.request_id ?? '';
        if (j?.type === 'control_request' && j.request?.subtype === 'can_use_tool') asks.set(id, Date.now());
        else if (j?.type === 'control_cancel_request') asks.delete(id);
        else if (j?.type === 'result') {
          result = j.is_error ? { ok: false, error: String(j.result || j.subtype || '에러가 났어요') } : { ok: true };
          onResult();
        }
      }
    },
    /** Claude asks here and through the hook at once. The card decides; without one the work would wait forever. */
    tick(now: number): void {
      if (!asks.size) return;
      const card = hasCard();
      for (const [id, seen] of asks) {
        if (card) asks.set(id, now);
        else if (now - seen > NO_CARD_MS) {
          asks.delete(id);
          write(denyMessage(id));
        }
      }
    },
    result: () => result,
  };
}

/** One turn. Resolves when Claude is done with it. */
function run(id: string, cwd: string, idArgs: string[], text: string): Promise<WorkResult> {
  const env = { ...process.env };
  delete env.BIG_STAR_PET_ASK; // unlike a chat question, the pet reacts to this one
  const p: ChildProcess & { cancelled?: boolean } = spawnClaude([...ARGS, ...HOST, ...idArgs], cwd, env);
  running.set(id, p);
  return new Promise((resolve) => {
    let err = '';
    const host = createHost(
      (l) => p.stdin?.write(l),
      () => listRequests(Date.now()).some((r) => r.session === id),
      () => p.stdin?.end(),
    );
    const timer = setInterval(() => host.tick(Date.now()), 500);
    const finish = (r: WorkResult) => {
      clearInterval(timer);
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
