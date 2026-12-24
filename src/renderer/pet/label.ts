// Bubble text: "[project] " prefix with several terminals, " · n분째" while busy, " (n분 걸림)" on Stop (SPEC 4-6).
import type { IncomingState, PetStateName } from '@shared/types';

export interface Tracked {
  project: string;
  last: number;
  start: number | null;
}

const MIN = 60_000;
const ACTIVE_MS = 10 * MIN;
export const STALE_MS = 10 * MIN;

const BUSY: PetStateName[] = ['thinking', 'working'];
const TIMED: PetStateName[] = ['thinking', 'working', 'waiting', 'error'];

/** Record session timing (mutates `sessions`). Returns the state, with "(n분 걸림)" added on a long Stop. */
export function track(sessions: Map<string, Tracked>, s: IncomingState, now: number): IncomingState {
  if (!s.session || s.local) return s;
  const v = sessions.get(s.session) ?? { project: '', last: now, start: null };
  v.project = s.project ?? '';
  v.last = now;
  if (s.event === 'UserPromptSubmit' || (v.start === null && BUSY.includes(s.state))) v.start = now;
  let took = 0;
  if (s.event === 'Stop' && v.start !== null) {
    took = now - v.start;
    v.start = null;
  }
  if (s.event === 'SessionEnd') v.start = null;
  sessions.set(s.session, v);
  return took >= MIN ? { ...s, message: `${s.message} (${Math.floor(took / MIN)}분 걸림)` } : s;
}

export function labelFor(s: IncomingState, sessions: Map<string, Tracked>, now: number): string {
  const v = s.session ? sessions.get(s.session) : undefined;
  let msg = s.message;
  if (v?.start != null && TIMED.includes(s.state)) {
    const m = Math.floor((now - v.start) / MIN);
    if (m >= 1) msg += ` · ${m}분째`;
  }
  let active = 0;
  for (const t of sessions.values()) if (now - t.last < ACTIVE_MS) active++;
  return s.project && active > 1 ? `[${s.project}] ${msg}` : msg;
}

/** A busy state this old means we missed the end (e.g. app started much later) → show idle. */
export const isStale = (s: IncomingState, now: number): boolean =>
  now - s.ts > STALE_MS && (BUSY.includes(s.state) || s.state === 'waiting');
