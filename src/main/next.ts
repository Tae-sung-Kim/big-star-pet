// Next instruction from the chat window (SPEC 5-8): which sessions are working, and what waits for them.
import { readNext, setNext } from '@shared/next';
import type { NextInfo, PetState } from '@shared/types';

export type LastSignal = Pick<PetState, 'session' | 'state' | 'message' | 'ts'>;
const last = new Map<string, LastSignal>();

/** Every hook signal goes through here. */
export const noteSignal = (s: LastSignal): void => void last.set(s.session, s);
export const lastSignal = (id: string): LastSignal | undefined => last.get(id);

const turnOver = new Set<string>();

/**
 * A helper agent can end after the whole turn did: its "back to the main work" must not bring the pet back to work.
 * null = ignore the signal. Call before noteSignal.
 */
export function settle(s: PetState): PetState | null {
  if (s.event === 'Stop') turnOver.add(s.session);
  if (s.event === 'UserPromptSubmit') turnOver.delete(s.session);
  if (s.event !== 'SubagentStop') return s;
  const now = last.get(s.session)?.state;
  if (now !== 'thinking' && now !== 'working' && now !== 'error') return null; // over, or still waiting for an answer
  return turnOver.has(s.session) ? { ...s, state: 'idle', message: '' } : s;
}

/** Only a working session will reach the Stop that takes the instruction. */
const busy = (id: string): boolean =>
  ['thinking', 'working', 'waiting', 'error'].includes(last.get(id)?.state ?? 'idle');

export const nextInfo = (id: string): NextInfo => ({ id, text: readNext(id), busy: busy(id) });

export function scheduleNext(id: string, text: string): NextInfo {
  setNext(id, text.trim());
  return nextInfo(id);
}
