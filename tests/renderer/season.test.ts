import { describe, expect, it } from 'vitest';
import { seasonFor } from '../../src/renderer/pet/season';

const d = (m: number, day: number) => new Date(2026, m - 1, day, 12);

describe('seasonFor', () => {
  it.each([
    [11, 30, null],
    [12, 1, 'santa'],
    [12, 31, 'santa'],
    [1, 1, 'party'],
    [1, 15, 'party'],
    [1, 16, null],
    [10, 19, null],
    [10, 20, 'witch'],
    [10, 31, 'witch'],
    [6, 15, null],
  ])('%i/%i → %s', (m, day, want) => {
    expect(seasonFor(d(m, day))).toBe(want);
  });
});
