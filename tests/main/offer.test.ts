import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { commit } from '../../src/main/commit';
import { noteSignal } from '../../src/main/next';
import { gitDone, makeOffer, offerCommit } from '../../src/main/offer';
import { setOffers } from '../../src/main/petWindow';
import { cwdOf } from '../../src/main/transcript';
import type { ChangedFile, Changes, PetState } from '../../src/shared/types';

vi.mock('../../src/main/petWindow', () => ({ setOffers: vi.fn() }));
vi.mock('../../src/main/transcript', () => ({ cwdOf: vi.fn() }));

const s = { session: 's', project: 'p', ts: 1 };
const file = (path: string, secret?: boolean): ChangedFile => ({
  path,
  kind: 'new',
  untracked: true,
  added: 0,
  deleted: 0,
  secret,
});
const push = { remote: 'origin', url: 'u', branch: 'b', sha: 'x', commits: 1 };
const changes = (files: ChangedFile[], more: Partial<Changes> = {}): Changes => ({ files, more: 0, ...more });

it('offers files without the secret ones; nothing left = no card', () => {
  expect(makeOffer(s, changes([file('a'), file('.env', true)]))).toMatchObject({ files: [{ path: 'a' }], left: 1 });
  expect(makeOffer(s, changes([file('.env', true)]))).toBeNull();
  expect(makeOffer(s, changes([]))).toBeNull();
  expect(makeOffer(s, changes([], { push }))).toMatchObject({ files: [], push });
});

it('shows a card only after a turn that changed something, and takes it back when the work goes on or is committed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pet-offer-'));
  try {
    vi.mocked(cwdOf).mockReturnValue(dir);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: dir });
    git('init', '-q');
    git('config', 'user.name', 't');
    git('config', 'user.email', 't@t');
    writeFileSync(join(dir, 'old.txt'), 'here before the turn');
    const signal = async (event: string, state: PetState['state']) => {
      const p: PetState = { ...s, event, state, message: '', tool: '', reaction: '' };
      noteSignal(p);
      await offerCommit(p);
    };
    const shown = () => vi.mocked(setOffers).mock.lastCall?.[0].map((o) => o.files.map((f) => f.path)) ?? [];

    await signal('UserPromptSubmit', 'thinking'); // only a question
    await signal('Stop', 'done');
    expect(shown()).toEqual([]);

    await signal('UserPromptSubmit', 'thinking');
    writeFileSync(join(dir, 'new.txt'), 'n');
    await signal('Stop', 'done');
    expect(shown()).toEqual([['new.txt', 'old.txt']]);

    await signal('UserPromptSubmit', 'thinking'); // unanswered: closed now, back after the turn
    expect(shown()).toEqual([]);
    await signal('Stop', 'done');
    expect(shown()).toEqual([['new.txt', 'old.txt']]);

    expect(await commit(dir, ['new.txt', 'old.txt'], 'x')).toEqual({ ok: true });
    await gitDone(dir);
    expect(shown()).toEqual([]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30_000);
