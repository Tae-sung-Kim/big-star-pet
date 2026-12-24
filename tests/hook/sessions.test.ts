import { describe, expect, it } from 'vitest';
import { updateSessions } from '../../src/hook/sessions';
import type { Sessions } from '../../src/shared/types';

const entry = (ts: number) => ({ transcript: `/t/${ts}.jsonl`, project: 'p', cwd: '/p', ts, ended: false });

describe('updateSessions', () => {
  it('adds or replaces the session entry', () => {
    const out = updateSessions(
      { a: entry(1) },
      'a',
      { transcript: '/t/a.jsonl', project: 'x', cwd: '/x', ended: false },
      5,
    );
    expect(out).toEqual({ a: { transcript: '/t/a.jsonl', project: 'x', cwd: '/x', ts: 5, ended: false } });
  });

  it('marks ended', () => {
    const out = updateSessions({}, 'a', { transcript: '/t', project: 'p', cwd: '/p', ended: true }, 1);
    expect(out.a?.ended).toBe(true);
  });

  it('keeps only the 15 most recent', () => {
    const ss: Sessions = {};
    for (let i = 0; i < 20; i++) ss[`s${i}`] = entry(i);
    const out = updateSessions(ss, 'new', { transcript: '/t', project: 'p', cwd: '/p', ended: false }, 100);
    const ids = Object.keys(out);
    expect(ids).toHaveLength(15);
    expect(ids).toContain('new');
    expect(ids).toContain('s19');
    expect(ids).not.toContain('s5'); // s0..s5 are the oldest 6 → dropped
    expect(ids).toContain('s6');
  });

  it('tolerates junk in the existing file', () => {
    const out = updateSessions(
      { bad: null } as unknown as Sessions,
      'a',
      { transcript: '/t', project: 'p', cwd: '/p', ended: false },
      1,
    );
    expect(Object.keys(out)).toContain('a');
  });
});
