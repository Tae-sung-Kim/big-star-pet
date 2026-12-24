// sessions.json: where each Claude Code session's transcript lives (for the chat Code tab).
import { readJson, writeJsonAtomic } from '@shared/files';
import { paths } from '@shared/paths';
import type { SessionInfo, Sessions } from '@shared/types';

const KEEP = 15;

/** Pure: add/replace one session and keep only the most recent 15. */
export function updateSessions(prev: Sessions, id: string, info: Omit<SessionInfo, 'ts'>, now: number): Sessions {
  const all: Sessions = { ...prev, [id]: { ...info, ts: now } };
  const valid = Object.entries(all).filter(([, s]) => s && typeof s === 'object');
  return Object.fromEntries(valid.sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, KEEP));
}

export function recordSession(id: string, info: Omit<SessionInfo, 'ts'>, now: number): void {
  const raw = readJson(paths.sessions(), {});
  const prev = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Sessions) : {};
  writeJsonAtomic(paths.sessions(), updateSessions(prev, id, info, now));
}
