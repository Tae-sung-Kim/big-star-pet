import { describe, expect, it } from 'vitest';
import { isStale, labelFor, type Tracked, track } from '../../src/renderer/pet/label';
import type { IncomingState } from '../../src/shared/types';

const MIN = 60_000;
const T0 = 1_000_000_000;
const st = (p: Partial<IncomingState>): IncomingState => ({ state: 'working', message: '일하는 중', ts: T0, ...p });

describe('track + labelFor', () => {
  it('shows the plain message for one fresh session', () => {
    const ss = new Map<string, Tracked>();
    const s = track(ss, st({ session: 'a', project: 'game', event: 'UserPromptSubmit', state: 'thinking' }), T0);
    expect(labelFor(s, ss, T0)).toBe('일하는 중');
  });

  it('adds " · n분째" after a minute while busy', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', event: 'UserPromptSubmit', state: 'thinking' }), T0);
    const s = track(ss, st({ session: 'a', event: 'PreToolUse' }), T0 + 3 * MIN);
    expect(labelFor(s, ss, T0 + 3 * MIN)).toBe('일하는 중 · 3분째');
    for (const state of ['thinking', 'waiting', 'error'] as const) {
      expect(labelFor({ ...s, state }, ss, T0 + 3 * MIN)).toBe('일하는 중 · 3분째');
    }
    expect(labelFor({ ...s, state: 'done' }, ss, T0 + 3 * MIN)).toBe('일하는 중');
    expect(labelFor(s, ss, T0 + 59_000)).toBe('일하는 중');
  });

  it('starts the clock on the first thinking/working even without UserPromptSubmit', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', event: 'PreToolUse' }), T0);
    expect(ss.get('a')?.start).toBe(T0);
    track(ss, st({ session: 'a', event: 'PostToolUse' }), T0 + MIN);
    expect(ss.get('a')?.start).toBe(T0);
  });

  it('prefixes [project] only when 2+ sessions were active in the last 10 minutes', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', project: 'web' }), T0);
    const b = track(ss, st({ session: 'b', project: 'game' }), T0 + MIN);
    expect(labelFor(b, ss, T0 + MIN)).toBe('[game] 일하는 중');
    expect(labelFor(b, ss, T0 + 11 * MIN)).toBe('일하는 중 · 10분째'); // a went quiet → no prefix
  });

  it('appends " (n분 걸림)" on Stop after a minute, then resets the clock', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', event: 'UserPromptSubmit', state: 'thinking' }), T0);
    const s = track(ss, st({ session: 'a', event: 'Stop', state: 'done', message: '끝!' }), T0 + 2 * MIN);
    expect(s.message).toBe('끝! (2분 걸림)');
    expect(ss.get('a')?.start).toBeNull();
  });

  it('no "걸림" for quick tasks', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', event: 'UserPromptSubmit', state: 'thinking' }), T0);
    expect(track(ss, st({ session: 'a', event: 'Stop', state: 'done', message: '끝!' }), T0 + 30_000).message).toBe(
      '끝!',
    );
  });

  it('SessionEnd resets the clock', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', event: 'UserPromptSubmit', state: 'thinking' }), T0);
    track(ss, st({ session: 'a', event: 'SessionEnd', state: 'sleep' }), T0 + MIN);
    expect(ss.get('a')?.start).toBeNull();
  });

  it('does not record local (chat window) states', () => {
    const ss = new Map<string, Tracked>();
    track(ss, st({ session: 'a', local: true }), T0);
    track(ss, st({ local: true }), T0);
    expect(ss.size).toBe(0);
  });
});

describe('isStale', () => {
  it('treats busy states older than 10 minutes as stale', () => {
    expect(isStale(st({ state: 'working', ts: T0 }), T0 + 11 * MIN)).toBe(true);
    expect(isStale(st({ state: 'thinking', ts: T0 }), T0 + 11 * MIN)).toBe(true);
    expect(isStale(st({ state: 'waiting', ts: T0 }), T0 + 11 * MIN)).toBe(true);
    expect(isStale(st({ state: 'done', ts: T0 }), T0 + 11 * MIN)).toBe(false);
    expect(isStale(st({ state: 'working', ts: T0 }), T0 + 9 * MIN)).toBe(false);
  });
});
