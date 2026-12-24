// Session list (SPEC 5-11): what every recent conversation is doing right now.
import { listRequests } from '@shared/requests';
import type { SessionRow, SessionStatus, TermSession } from '@shared/types';
import { type LastSignal, lastSignal } from './next';
import { listSessions } from './transcript';
import { workRunning } from './work';

const QUIET_MS = 10 * 60_000;
const ORDER: SessionStatus[] = ['waiting', 'working', 'quiet', 'done', 'rest', 'ended'];

/** Pure. `card`: a permission card is open. `running`: work the pet itself started and still sees. */
export function statusOf(
  s: Pick<TermSession, 'ended'>,
  last: LastSignal | undefined,
  card: boolean,
  running: boolean,
  now: number,
): SessionStatus {
  if (card) return 'waiting';
  if (running) return 'working';
  if (!last) return s.ended ? 'ended' : 'rest';
  if (last.state === 'sleep') return 'ended';
  if (last.state === 'done') return 'done';
  if (last.state === 'idle') return 'rest';
  // Esc in the terminal sends no signal, so a long silence may mean it stopped
  if (now - last.ts > QUIET_MS) return 'quiet';
  return last.state === 'waiting' ? 'waiting' : 'working';
}

export function overview(): SessionRow[] {
  const now = Date.now();
  const cards = new Set(listRequests(now).map((r) => r.session));
  return listSessions()
    .map((s): SessionRow => {
      const last = lastSignal(s.id);
      const status = statusOf(s, last, cards.has(s.id), workRunning(s.id), now);
      return { id: s.id, project: s.project, ts: s.ts, work: !!s.work, status, message: last?.message ?? '' };
    })
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.ts - a.ts);
}
