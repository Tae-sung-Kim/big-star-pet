import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearAnswered, requestDetail } from '../../src/hook/permission';
import { writeJsonAtomic } from '../../src/shared/files';
import { paths } from '../../src/shared/paths';
import { addRequest, answerRequest, listRequests } from '../../src/shared/requests';
import { type PermissionCard, WAIT_MS } from '../../src/shared/types';

const ENTRY = resolve(import.meta.dirname, '../../src/hook/index.ts');
const DEAD_PID = 2 ** 30;
let home: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-perm-'));
  vi.stubEnv('BIG_STAR_PET_HOME', home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const card = (over: Partial<PermissionCard> = {}): PermissionCard => ({
  id: 'a',
  pid: process.pid,
  session: 's1',
  project: 'game',
  tool: 'Bash',
  detail: 'command: ls',
  ts: Date.now(),
  ...over,
});
const ids = () => listRequests(Date.now()).map((r) => r.id);

/** Runs the real hook entry; resolves with its stdout and exit code. */
function hook(session: string, tool: string, command: string) {
  const p = spawn(process.execPath, ['--import', 'tsx', ENTRY], { env: { ...process.env, BIG_STAR_PET_ASK: '' } });
  let out = '';
  p.stdout.on('data', (c) => (out += c));
  const result = new Promise<{ out: string; code: number | null }>((r) => p.on('close', (code) => r({ out, code })));
  p.stdin.end(
    JSON.stringify({
      hook_event_name: 'PermissionRequest',
      session_id: session,
      cwd: `/dev/${session}`,
      tool_name: tool,
      tool_input: { command },
    }),
  );
  return result;
}

describe('requests', () => {
  it('lists pending ones oldest first; drops expired and dead ones', () => {
    const now = Date.now();
    addRequest(card({ id: 'new', ts: now }));
    addRequest(card({ id: 'old', ts: now - 1000 }));
    addRequest(card({ id: 'expired', ts: now - WAIT_MS - 1 }));
    addRequest(card({ id: 'dead', pid: DEAD_PID }));
    expect(listRequests(now).map((r) => r.id)).toEqual(['old', 'new']);
    expect(readdirSync(paths.requests()).sort()).toEqual(['new.json', 'old.json']);
  });

  it('answers only a pending id', () => {
    addRequest(card());
    expect(answerRequest('../config', 'allow', Date.now())).toBe(false);
    expect(answerRequest('a', 'allow', Date.now())).toBe(true);
    expect(answerRequest('a', 'deny', Date.now())).toBe(false);
  });
});

describe('clearAnswered (answered in the terminal)', () => {
  const event = (over: object) => clearAnswered({ session_id: 's1', ...over }, Date.now());

  it('PostToolUse clears only the same call of the same session', () => {
    addRequest(card({ id: 'same' }));
    addRequest(card({ id: 'otherCommand', detail: 'command: pwd' }));
    addRequest(card({ id: 'otherSession', session: 's2' }));
    event({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } });
    expect(ids().sort()).toEqual(['otherCommand', 'otherSession']);
  });

  it('a new prompt clears the whole session; a parallel PreToolUse clears nothing', () => {
    addRequest(card());
    addRequest(card({ id: 'b', session: 's2' }));
    event({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } });
    expect(ids()).toHaveLength(2);
    event({ hook_event_name: 'UserPromptSubmit' });
    expect(ids()).toEqual(['b']);
  });
});

it('requestDetail shows every field in full', () => {
  const long = 'x'.repeat(5000);
  expect(requestDetail({ command: long, dangerouslyDisableSandbox: true })).toBe(
    `command: ${long}\ndangerouslyDisableSandbox: true`,
  );
});

describe('hook entry', () => {
  it('two sessions at once each get their own answer', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const a = hook('s1', 'Bash', 'ls');
    const b = hook('s2', 'Bash', 'rm -rf /');
    await vi.waitFor(() => expect(ids()).toHaveLength(2), { timeout: 8000 });
    for (const r of listRequests(Date.now())) answerRequest(r.id, r.session === 's1' ? 'allow' : 'deny', Date.now());
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra.code).toBe(0);
    expect(JSON.parse(ra.out).hookSpecificOutput).toEqual({
      hookEventName: 'PermissionRequest',
      decision: { behavior: 'allow' },
    });
    expect(JSON.parse(rb.out).hookSpecificOutput.decision.behavior).toBe('deny');
    expect(readdirSync(paths.requests())).toEqual([]);
  }, 15_000);

  it('stays silent and does not wait when the app is off or the tool needs the terminal', async () => {
    const off = await hook('s1', 'Bash', 'ls');
    expect(off).toEqual({ out: '', code: 0 });
    writeJsonAtomic(paths.appPid(), process.pid);
    expect(await hook('s1', 'AskUserQuestion', '')).toEqual({ out: '', code: 0 });
    expect(ids()).toEqual([]);
  }, 15_000);

  it('exits silently when the request was cleared (terminal answered first)', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const p = hook('s1', 'Bash', 'ls');
    await vi.waitFor(() => expect(ids()).toHaveLength(1), { timeout: 8000 });
    clearAnswered({ hook_event_name: 'Stop', session_id: 's1' }, Date.now());
    expect(await p).toEqual({ out: '', code: 0 });
  }, 15_000);
});
