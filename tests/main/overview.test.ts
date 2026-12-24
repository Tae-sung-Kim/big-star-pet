import { expect, it } from 'vitest';
import { statusOf } from '../../src/main/overview';
import type { PetStateName } from '../../src/shared/types';

const NOW = 10_000_000;
const at = (state: PetStateName, ago = 0) => ({ session: 's', state, message: '', ts: NOW - ago });
const status = (last?: ReturnType<typeof at>, card = false, running = false, ended = false) =>
  statusOf({ ended }, last, card, running, NOW);

it('statusOf', () => {
  expect(status(at('working'), true)).toBe('waiting');
  expect(status(at('waiting'))).toBe('waiting');
  expect(status(at('thinking'))).toBe('working');
  expect(status(at('working', 11 * 60_000))).toBe('quiet');
  expect(status(at('working', 11 * 60_000), false, true)).toBe('working'); // a long command of pet work
  expect(status(at('done'))).toBe('done');
  expect(status(at('sleep'))).toBe('ended');
  expect(status()).toBe('rest');
  expect(status(undefined, false, false, true)).toBe('ended');
});
