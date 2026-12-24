import { expect, it } from 'vitest';
import { noteSignal, settle } from '../../src/main/next';
import type { PetState, PetStateName } from '../../src/shared/types';

const sig = (event: string, state: PetStateName): PetState => ({
  event,
  state,
  message: 'm',
  reaction: '',
  tool: '',
  project: 'p',
  session: 's',
  ts: 1,
});
const feed = (s: PetState): PetState | null => {
  const r = settle(s);
  if (r) noteSignal(r);
  return r;
};

it('a helper agent ending after the turn does not put the pet back to work', () => {
  const helper = sig('SubagentStop', 'working');
  expect(feed(helper)).toBeNull(); // nothing known yet
  feed(sig('UserPromptSubmit', 'thinking'));
  expect(feed(helper)).toEqual(helper);
  feed(sig('PermissionRequest', 'waiting'));
  expect(feed(helper)).toBeNull();
  feed(sig('Stop', 'done'));
  expect(feed(helper)).toBeNull();
  feed(sig('PreToolUse', 'working')); // a background helper still works after Stop
  expect(feed(helper)).toMatchObject({ state: 'idle', message: '' });
});
