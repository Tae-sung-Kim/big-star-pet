import { describe, expect, it } from 'vitest';
import { decideNotify } from '../../src/main/notify';
import type { PetState } from '../../src/shared/types';

const st = (p: Partial<PetState>): PetState => ({
  state: 'idle',
  message: '',
  event: '',
  tool: '',
  ts: 0,
  project: 'app',
  session: 's1',
  reaction: '',
  ...p,
});

const prompt = (ts: number, session = 's1') => st({ event: 'UserPromptSubmit', state: 'thinking', ts, session });
const stop = (ts: number, session = 's1') => st({ event: 'Stop', state: 'done', ts, session });

describe('decideNotify', () => {
  it('leaves PermissionRequest to the Notification that follows (no double alert)', () => {
    expect(decideNotify(st({ state: 'waiting', event: 'PermissionRequest' }), new Map(), 99, true)).toBeNull();
  });

  it('always notifies on waiting', () => {
    const n = decideNotify(
      st({ state: 'waiting', event: 'Notification', message: '허락 필요: Bash' }),
      new Map(),
      0,
      true,
    );
    expect(n).toEqual({ title: '? 확인 필요 · app', body: '허락 필요: Bash' });
  });

  it('leaves out the project when there is none', () => {
    expect(decideNotify(st({ state: 'waiting', project: '' }), new Map(), 0, true)?.title).toBe('? 확인 필요');
  });

  it('skips a short Stop while the user is active', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(1000), m, 0, true);
    expect(decideNotify(stop(20_000), m, 5, true)).toBeNull();
  });

  it('notifies a Stop that took 30s+, with minutes', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(0), m, 0, true);
    expect(decideNotify(stop(150_000), m, 0, true)).toEqual({
      title: '✓ 작업 끝 · app',
      body: '2분 걸렸어요. 결과 확인해 보세요',
    });
  });

  it('under a minute has no minutes', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(0), m, 0, true);
    expect(decideNotify(stop(40_000), m, 0, true)?.body).toBe('결과 확인해 보세요');
  });

  it('notifies a short Stop when the user has been idle 30s+', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(0), m, 0, true);
    expect(decideNotify(stop(5_000), m, 30, true)?.body).toBe('결과 확인해 보세요');
  });

  it('a Stop without a known start counts as 0s', () => {
    expect(decideNotify(stop(99_000), new Map(), 0, true)).toBeNull();
  });

  it('tracks start per session and forgets it after Stop', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(0, 'a'), m, 0, true);
    decideNotify(prompt(60_000, 'b'), m, 0, true);
    expect(decideNotify(stop(70_000, 'b'), m, 0, true)).toBeNull();
    expect(decideNotify(stop(70_000, 'a'), m, 0, true)?.body).toBe('1분 걸렸어요. 결과 확인해 보세요');
    expect(m.size).toBe(0);
  });

  it('nothing when turned off, but still tracks the start', () => {
    const m = new Map<string, number>();
    decideNotify(prompt(0), m, 0, false);
    expect(m.get('s1')).toBe(0);
    expect(decideNotify(stop(120_000), m, 0, false)).toBeNull();
    expect(decideNotify(st({ state: 'waiting' }), m, 0, false)).toBeNull();
  });

  it('ignores other states', () => {
    expect(decideNotify(st({ state: 'working', event: 'PreToolUse' }), new Map(), 99, true)).toBeNull();
    expect(decideNotify(st({ state: 'done', event: 'Notification' }), new Map(), 99, true)).toBeNull();
  });
});
