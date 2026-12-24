// PermissionRequest: leave a request for the pet, wait for its button, hand the answer to Claude Code (SPEC 3-6).
// The terminal prompt stays usable meanwhile; whichever answers first wins.
import { addRequest, hasRequest, listRequests, petRunning, readAnswer, removeRequest } from '@shared/requests';
import { type PermissionBehavior, WAIT_MS } from '@shared/types';
import type { HookInput } from './decide';

/** Allowing these also needs the user's choice (`updatedInput`), so they stay in the terminal. */
export const TERMINAL_ONLY = ['AskUserQuestion', 'ExitPlanMode'];

/** Everything the tool would get, untruncated: the user decides from this text. */
export const requestDetail = (input: Record<string, unknown> = {}): string =>
  Object.entries(input)
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join('\n');

export const decisionOutput = (behavior: PermissionBehavior): string =>
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PermissionRequest',
      decision: behavior === 'allow' ? { behavior } : { behavior, message: 'The user denied this request.' },
    },
  });

/** Claude Code doesn't stop our waiting hook when the terminal answers first, so later events clear the request. */
export function clearAnswered(d: HookInput, now: number): void {
  const event = d.hook_event_name ?? '';
  const all = ['UserPromptSubmit', 'Stop', 'SessionEnd'].includes(event);
  if (!all && event !== 'PostToolUse' && event !== 'PostToolUseFailure') return;
  for (const r of listRequests(now)) {
    if (r.session !== d.session_id) continue;
    if (all || (r.tool === d.tool_name && r.detail === requestDetail(d.tool_input))) removeRequest(r.id);
  }
}

/** False when the pet can't answer this one. Otherwise calls `finish` once, with the output to print ('' = none). */
export function waitForPet(d: HookInput, project: string, now: number, finish: (out: string) => void): boolean {
  if (d.hook_event_name !== 'PermissionRequest' || !d.tool_name || TERMINAL_ONLY.includes(d.tool_name)) return false;
  if (!petRunning()) return false;
  const id = `${now}-${process.pid}`;
  addRequest({
    id,
    pid: process.pid,
    session: d.session_id ?? '',
    project,
    tool: d.tool_name,
    detail: requestDetail(d.tool_input),
    ts: now,
  });
  const timer = setInterval(() => {
    const answer = readAnswer(id);
    if (!answer && hasRequest(id) && petRunning() && Date.now() - now < WAIT_MS) return;
    clearInterval(timer);
    try {
      removeRequest(id);
    } catch {
      // the pet deletes leftovers
    }
    finish(answer ? decisionOutput(answer) : '');
  }, 200);
  return true;
}
