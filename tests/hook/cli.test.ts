import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

// Runs the real hook entry (via tsx) against a temp BIG_STAR_PET_HOME.
const ENTRY = resolve(import.meta.dirname, '../../src/hook/index.ts');
let home: string;

function run(stdin: string, env: Record<string, string> = {}) {
  return spawnSync(process.execPath, ['--import', 'tsx', ENTRY], {
    input: stdin,
    env: { ...process.env, BIG_STAR_PET_ASK: '', BIG_STAR_PET_HOME: home, ...env },
    encoding: 'utf8',
    timeout: 10_000,
  });
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-hook-'));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe('hook entry', () => {
  it('writes state.json and sessions.json silently', () => {
    const r = run(
      JSON.stringify({
        hook_event_name: 'Stop',
        session_id: 'abc',
        transcript_path: '/t/abc.jsonl',
        cwd: '/dev/game',
      }),
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(r.stderr).toBe('');
    const state = JSON.parse(readFileSync(join(home, 'state.json'), 'utf8'));
    expect(state).toMatchObject({ state: 'done', event: 'Stop', project: 'game', session: 'abc' });
    const ss = JSON.parse(readFileSync(join(home, 'sessions.json'), 'utf8'));
    expect(ss.abc).toMatchObject({ transcript: '/t/abc.jsonl', project: 'game', cwd: '/dev/game', ended: false });
  });

  it('writes nothing when BIG_STAR_PET_ASK is set', () => {
    const r = run(JSON.stringify({ hook_event_name: 'Stop' }), { BIG_STAR_PET_ASK: '1' });
    expect(r.status).toBe(0);
    expect(existsSync(join(home, 'state.json'))).toBe(false);
  });

  it('survives empty or broken input', () => {
    for (const input of ['', '{not json']) {
      const r = run(input);
      expect(r.status).toBe(0);
      expect(r.stdout).toBe('');
    }
    expect(existsSync(join(home, 'state.json'))).toBe(false);
  });

  it('skips sessions.json without transcript_path', () => {
    run(JSON.stringify({ hook_event_name: 'UserPromptSubmit', session_id: 'x' }));
    expect(existsSync(join(home, 'state.json'))).toBe(true);
    expect(existsSync(join(home, 'sessions.json'))).toBe(false);
  });
});
