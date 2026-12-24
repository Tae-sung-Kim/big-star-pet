import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  alwaysAllow,
  clearAnswered,
  decisionOutput,
  deniedIn,
  parseQuestions,
  requestDetail,
} from '../../src/hook/permission';
import { readJson, writeJsonAtomic } from '../../src/shared/files';
import { setNext } from '../../src/shared/next';
import { paths } from '../../src/shared/paths';
import { addRequest, answerRequest, dismissRequest, listRequests, parseAnswer } from '../../src/shared/requests';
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
function hook(session: string, tool: string, command: string, transcript_path?: string) {
  const p = spawn(process.execPath, ['--import', 'tsx', ENTRY], { env: { ...process.env, BIG_STAR_PET_ASK: '' } });
  let out = '';
  p.stdout.on('data', (c) => (out += c));
  const result = new Promise<{ out: string; code: number | null }>((r) => p.on('close', (code) => r({ out, code })));
  p.stdin.end(
    JSON.stringify({
      hook_event_name: 'PermissionRequest',
      session_id: session,
      cwd: `/dev/${session}`,
      transcript_path,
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
    expect(answerRequest('../config', { behavior: 'allow' }, Date.now())).toBe(false);
    expect(answerRequest('a', { behavior: 'allow' }, Date.now())).toBe(true);
    expect(answerRequest('a', { behavior: 'deny' }, Date.now())).toBe(false);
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

const NO = "The user doesn't want to proceed with this tool use. The tool use was rejected";
const entry = (block: object, ts: number) =>
  `${JSON.stringify({ timestamp: new Date(ts).toISOString(), message: { content: [block] } })}\n`;
const call = (id: string, command: string) => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
const result = (id: string, content: string) => ({ type: 'tool_result', tool_use_id: id, is_error: true, content });

it('deniedIn: only a new rejection of the same call counts', () => {
  const t = 1_000_000;
  const denied = (log: string) => deniedIn(log, 'Bash', 'command: ls', t);
  expect(denied(entry(call('1', 'ls'), t - 9) + entry(result('1', NO), t + 9))).toBe(true);
  expect(denied(entry(call('1', 'ls'), t - 9) + entry(result('1', NO), t - 5))).toBe(false); // earlier try
  expect(denied(entry(call('1', 'pwd'), t - 9) + entry(result('1', NO), t + 9))).toBe(false); // other command
  expect(denied(entry(call('1', 'ls'), t - 9) + entry(result('1', 'exit 1'), t + 9))).toBe(false); // ran and failed
  expect(denied(`cut "tool_use\n${entry(call('1', 'ls'), t)}`)).toBe(false);
});

describe('answers', () => {
  const decision = (...a: Parameters<typeof decisionOutput>) =>
    JSON.parse(decisionOutput(...a)).hookSpecificOutput.decision;

  it('deny carries the reason', () => {
    expect(decision({ behavior: 'deny', message: 'use pnpm' }, {}).message).toContain('use pnpm');
  });

  it('"always" is only applied when pressed, only for this session, never a deny rule or a wider mode', () => {
    const rule = { type: 'addRules', behavior: 'allow', rules: [{ toolName: 'Bash', ruleContent: 'npm view *' }] };
    const permission_suggestions = [
      { ...rule, destination: 'userSettings' },
      { ...rule, behavior: 'deny' },
      { type: 'setMode', mode: 'bypassPermissions', destination: 'session' },
    ];
    expect(alwaysAllow(permission_suggestions)?.label).toBe('Bash(npm view *)');
    expect(alwaysAllow([{ ...rule, rules: [{ toolName: 'Bash' }] }])?.label).toBe('Bash 전부');
    expect(alwaysAllow(undefined)).toBeNull();
    const d = { tool_name: 'Bash', permission_suggestions };
    expect(decision({ behavior: 'allow' }, d)).toEqual({ behavior: 'allow' });
    expect(decision({ behavior: 'allow', always: true }, d).updatedPermissions).toEqual([
      { ...rule, destination: 'session' },
    ]);
  });

  it('question tools get their input back, with the answers', () => {
    const tool_input = { questions: [{ question: 'Q', options: [{ label: 'A' }] }] };
    expect(parseQuestions(tool_input)).toEqual([
      { question: 'Q', options: [{ label: 'A', description: '' }], multiSelect: false },
    ]);
    expect(parseQuestions({ questions: [{}] })).toBeNull();
    const d = { tool_name: 'AskUserQuestion', tool_input };
    expect(decision({ behavior: 'allow', answers: { Q: 'A' } }, d).updatedInput).toEqual({
      ...tool_input,
      answers: { Q: 'A' },
    });
    expect(
      decision({ behavior: 'allow' }, { tool_name: 'ExitPlanMode', tool_input: { plan: 'p' } }).updatedInput,
    ).toEqual({ plan: 'p' });
  });

  it('a question answered in the terminal clears its card though the input now has answers', () => {
    addRequest(card({ tool: 'AskUserQuestion', detail: 'questions: []' }));
    clearAnswered(
      {
        hook_event_name: 'PostToolUse',
        session_id: 's1',
        tool_name: 'AskUserQuestion',
        tool_input: { answers: { Q: 'A' } },
      },
      Date.now(),
    );
    expect(ids()).toEqual([]);
  });

  it('parseAnswer drops anything unexpected', () => {
    for (const bad of [null, 'allow', {}, { behavior: 'maybe' }, { behavior: 'allow', answers: { Q: 1 } }])
      expect(parseAnswer(bad)).toBeNull();
  });
});

it('Stop hands over the next instruction once, and only while the pet runs', () => {
  const stop = () =>
    spawnSync(process.execPath, ['--import', 'tsx', ENTRY], {
      env: { ...process.env, BIG_STAR_PET_ASK: '' },
      input: JSON.stringify({ hook_event_name: 'Stop', session_id: 's1' }),
      encoding: 'utf8',
    }).stdout;
  setNext('s1', '테스트도');
  setNext('s1', '돌려줘');
  expect(stop()).toBe('');
  writeJsonAtomic(paths.appPid(), process.pid);
  expect(JSON.parse(stop()).hookSpecificOutput.additionalContext).toContain('테스트도\n돌려줘');
  expect(readJson(paths.state())).toMatchObject({ state: 'thinking', event: 'UserPromptSubmit' });
  expect(stop()).toBe('');
  expect(readJson(paths.state())).toMatchObject({ state: 'done' });
}, 15_000);

describe('hook entry', () => {
  it('two sessions at once each get their own answer', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const a = hook('s1', 'Bash', 'ls');
    const b = hook('s2', 'Bash', 'rm -rf /');
    await vi.waitFor(() => expect(ids()).toHaveLength(2), { timeout: 8000 });
    for (const r of listRequests(Date.now()))
      answerRequest(r.id, { behavior: r.session === 's1' ? 'allow' : 'deny' }, Date.now());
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

  it('denied in the terminal: the card goes away and the pet stops asking', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const log = join(home, 'talk.jsonl');
    writeFileSync(log, entry(call('1', 'ls'), Date.now()));
    const p = hook('s1', 'Bash', 'ls', log);
    await vi.waitFor(() => expect(ids()).toHaveLength(1), { timeout: 8000 });
    appendFileSync(log, entry(result('1', NO), Date.now()));
    expect(await p).toEqual({ out: '', code: 0 });
    expect(ids()).toEqual([]);
    expect(readJson(paths.state())).toMatchObject({ state: 'idle', session: 's1' });
  }, 15_000);

  it('card closed without an answer: silent, so the terminal prompt decides', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const p = hook('s1', 'Bash', 'ls');
    await vi.waitFor(() => expect(ids()).toHaveLength(1), { timeout: 8000 });
    expect(dismissRequest('../config', Date.now())).toBe(false);
    expect(dismissRequest(ids()[0] ?? '', Date.now())).toBe(true);
    expect(await p).toEqual({ out: '', code: 0 });
  }, 15_000);

  it('exits silently when the request was cleared (terminal answered first)', async () => {
    writeJsonAtomic(paths.appPid(), process.pid);
    const p = hook('s1', 'Bash', 'ls');
    await vi.waitFor(() => expect(ids()).toHaveLength(1), { timeout: 8000 });
    clearAnswered({ hook_event_name: 'Stop', session_id: 's1' }, Date.now());
    expect(await p).toEqual({ out: '', code: 0 });
  }, 15_000);
});
