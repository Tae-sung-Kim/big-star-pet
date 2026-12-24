// Commit card on the pet when a turn is over and it changed files or made commits (SPEC 4-13).
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Changes, CommitOffer, PetState } from '@shared/types';
import { listChanges, repo } from './changes';
import { lastSignal } from './next';
import { setOffers } from './petWindow';
import { cwdOf } from './transcript';

const offers = new Map<string, CommitOffer>(); // by session
const before = new Map<string, string>(); // session → the folder when its turn began
const running = new Set<string>(); // sessions whose turn has begun

const send = (): void => setOffers([...offers.values()]);

/** Pure. null = nothing to commit or push. Files that may hold passwords are left to the chat window. */
export function makeOffer(s: Pick<PetState, 'session' | 'project' | 'ts'>, c: Changes): CommitOffer | null {
  const files = c.files.filter((f) => !f.secret);
  if (!files.length && !c.push) return null;
  const left = c.files.length - files.length;
  return {
    id: `${s.session}:${s.ts}`,
    session: s.session,
    project: s.project,
    files,
    left,
    more: c.more,
    push: c.push,
  };
}

/** Changes whenever a file is edited again, even with the same line counts. */
async function look(cwd: string): Promise<{ changes: Changes; key: string }> {
  const [changes, r] = await Promise.all([listChanges(cwd), repo(cwd).catch(() => null)]);
  const times = changes.files.map((f) => [
    f.path,
    statSync(join(r?.root ?? cwd, f.path), { throwIfNoEntry: false })?.mtimeMs ?? 0,
  ]);
  return { changes, key: JSON.stringify([r?.base, times, changes.push?.commits]) };
}

export function dropOffer(session: string): void {
  if (offers.delete(session)) send();
}

/** Every hook signal goes through here, after noteSignal. */
export async function offerCommit(s: PetState): Promise<void> {
  // an unanswered card, a queued instruction or Esc: what changed so far still has to be offered
  const unfinished = running.has(s.session) || offers.has(s.session);
  if (s.state === 'thinking' || s.state === 'working') dropOffer(s.session);
  const starts = s.event === 'UserPromptSubmit';
  if (!starts && !(s.event === 'Stop' && s.state === 'done')) return;
  if (starts) running.add(s.session);
  else running.delete(s.session);
  const cwd = cwdOf(s.session);
  if (!cwd || (starts && unfinished)) return;
  const { changes, key } = await look(cwd);
  if (starts) {
    before.set(s.session, key);
    return;
  }
  const offer = makeOffer(s, changes);
  if (before.get(s.session) === key || !offer || lastSignal(s.session)?.state !== 'done') return; // or the next turn already began
  offers.set(s.session, offer);
  send();
}

/** After a commit or push from the pet or the chat: only pushing is left to offer. */
export async function gitDone(cwd: string): Promise<void> {
  const { push } = await listChanges(cwd);
  for (const o of offers.values()) {
    if (cwdOf(o.session) !== cwd) continue;
    if (push) offers.set(o.session, { ...o, files: [], left: 0, more: 0, push });
    else offers.delete(o.session);
  }
  send();
}
