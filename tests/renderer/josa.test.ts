import { expect, it } from 'vitest';
import { josa } from '../../src/renderer/josa';

it('picks the particle by the final consonant', () => {
  expect(josa('큰별', '이에요', '예요')).toBe('큰별이에요');
  expect(josa('두부', '이에요', '예요')).toBe('두부예요');
  expect(josa('Star', '이', '가')).toBe('Star가');
  expect(josa('⭐', '이', '가')).toBe('⭐가');
});
