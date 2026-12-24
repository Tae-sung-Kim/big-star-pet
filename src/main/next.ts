// Next instruction from the chat window (SPEC 5-8): which sessions are working, and what waits for them.
import { readNext, setNext } from '@shared/next';
import type { NextInfo, PetState } from '@shared/types';

const busy = new Set<string>();

/** Every hook signal goes through here. Only a working session will reach the Stop that takes the instruction. */
export function noteBusy(s: Pick<PetState, 'session' | 'state'>): void {
  if (['thinking', 'working', 'waiting', 'error'].includes(s.state)) busy.add(s.session);
  else busy.delete(s.session);
}

export const nextInfo = (id: string): NextInfo => ({ id, text: readNext(id), busy: busy.has(id) });

export function scheduleNext(id: string, text: string): NextInfo {
  setNext(id, text.trim());
  return nextInfo(id);
}
