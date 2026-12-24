import { expect, it, vi } from 'vitest';
import { makeOffer } from '../../src/main/offer';
import type { ChangedFile, Changes } from '../../src/shared/types';

vi.mock('../../src/main/petWindow', () => ({ setOffers: vi.fn() }));

const s = { session: 's', project: 'p', ts: 1 };
const file = (path: string, secret?: boolean): ChangedFile => ({
  path,
  kind: 'new',
  untracked: true,
  added: 0,
  deleted: 0,
  secret,
});
const push = { remote: 'origin', url: 'u', branch: 'b', commits: 1 };
const changes = (files: ChangedFile[], more: Partial<Changes> = {}): Changes => ({ files, more: 0, ...more });

it('offers files without the secret ones; nothing left = no card', () => {
  expect(makeOffer(s, changes([file('a'), file('.env', true)]))).toMatchObject({ files: [{ path: 'a' }], left: 1 });
  expect(makeOffer(s, changes([file('.env', true)]))).toBeNull();
  expect(makeOffer(s, changes([]))).toBeNull();
  expect(makeOffer(s, changes([], { push }))).toMatchObject({ files: [], push });
});
