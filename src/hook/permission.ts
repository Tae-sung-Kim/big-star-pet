// PermissionRequest: leave a request for the pet, wait for its button, hand the answer to Claude Code (SPEC 3-6).
// The terminal prompt stays usable meanwhile; whichever answers first wins.
import { statSync } from 'node:fs';
import { readBytes } from '@shared/files';
import { addRequest, hasRequest, listRequests, petRunning, readAnswer, removeRequest } from '@shared/requests';
import { publishState } from '@shared/states';
import { type PermissionAnswer, type PermissionCard, type Question, WAIT_MS } from '@shared/types';
import type { HookInput } from './decide';
import { explain } from './explain';

/** These ask the user something. Allowing them must hand the input back (`updatedInput`), with the answers. */
export const USER_INPUT_TOOLS = ['AskUserQuestion', 'ExitPlanMode'];

/** Everything the tool would get, untruncated: the user decides from this text. */
export const requestDetail = (input: Record<string, unknown> = {}): string =>
  Object.entries(input)
    .map(([k, v]) => `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join('\n');

/** Is this the call a request was made for? The question tools come back with the answers added to their input. */
const sameCall = (tool: string, detail: string, name: unknown, input: Record<string, unknown> | undefined): boolean =>
  name === tool && (USER_INPUT_TOOLS.includes(tool) || requestDetail(input) === detail);

/** AskUserQuestion input → questions for the card; null when it isn't in the shape we know. */
export function parseQuestions(input: Record<string, unknown> = {}): Question[] | null {
  if (!Array.isArray(input.questions) || !input.questions.length) return null;
  const out: Question[] = [];
  for (const q of input.questions) {
    if (typeof q?.question !== 'string' || !Array.isArray(q.options)) return null;
    const options = q.options.map((o: { label?: unknown; description?: unknown } | null) => ({
      label: String(o?.label ?? ''),
      description: String(o?.description ?? ''),
    }));
    out.push({ question: q.question, options, multiSelect: q.multiSelect === true });
  }
  return out;
}

interface PermissionUpdate {
  type?: string;
  behavior?: string;
  mode?: string;
  rules?: { toolName?: string; ruleContent?: string }[];
}

/** "Keep allowing" from Claude Code's own suggestions, limited to this session. null when there is nothing to offer. */
export function alwaysAllow(suggestions: unknown): { label: string; updates: object[] } | null {
  const labels: string[] = [];
  const updates: object[] = [];
  for (const s of (Array.isArray(suggestions) ? suggestions : []) as (PermissionUpdate | null)[]) {
    if (s?.type === 'addRules' && s.behavior === 'allow' && Array.isArray(s.rules) && s.rules.length) {
      labels.push(...s.rules.map((r) => (r.ruleContent ? `${r.toolName}(${r.ruleContent})` : `${r.toolName} 전부`)));
    } else if (s?.type === 'setMode' && s.mode === 'acceptEdits') labels.push('파일 수정 전부');
    else continue;
    updates.push({ ...s, destination: 'session' });
  }
  return updates.length ? { label: labels.join(', '), updates } : null;
}

export function toDecision(a: PermissionAnswer, d: HookInput): Record<string, unknown> {
  const decision: Record<string, unknown> = { behavior: a.behavior };
  if (a.behavior === 'deny') {
    decision.message = a.message
      ? `The user denied this request and said: ${a.message}`
      : 'The user denied this request.';
  } else {
    const always = a.always ? alwaysAllow(d.permission_suggestions) : null;
    if (always) decision.updatedPermissions = always.updates;
    if (USER_INPUT_TOOLS.includes(d.tool_name ?? '')) {
      decision.updatedInput = { ...d.tool_input, ...(a.answers ? { answers: a.answers } : {}) };
    }
  }
  return decision;
}

export const decisionOutput = (a: PermissionAnswer, d: HookInput): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: toDecision(a, d) } });

export const makeCard = (d: HookInput, project: string, id: string, now: number): PermissionCard => ({
  id,
  pid: process.pid,
  session: d.session_id ?? '',
  project,
  tool: d.tool_name ?? '',
  detail: requestDetail(d.tool_input),
  explain: USER_INPUT_TOOLS.includes(d.tool_name ?? '') ? undefined : explain(d.tool_name ?? '', d.tool_input),
  always: alwaysAllow(d.permission_suggestions)?.label,
  questions: (d.tool_name === 'AskUserQuestion' && parseQuestions(d.tool_input)) || undefined,
  ts: now,
});

/** Claude Code doesn't stop our waiting hook when the terminal answers first, so later events clear the request. */
export function clearAnswered(d: HookInput, now: number): void {
  const event = d.hook_event_name ?? '';
  const all = ['UserPromptSubmit', 'Stop', 'SessionEnd'].includes(event);
  if (!all && event !== 'PostToolUse' && event !== 'PostToolUseFailure') return;
  for (const r of listRequests(now)) {
    if (r.session !== d.session_id) continue;
    if (all || sameCall(r.tool, r.detail, d.tool_name, d.tool_input)) removeRequest(r.id);
  }
}

const TAIL = 1_000_000;

/**
 * Pure. Denying in the terminal fires no hook event, but the conversation file gets a "rejected" result at once.
 * `since`: older rejections of the same command don't count.
 */
export function deniedIn(jsonl: string, tool: string, detail: string, since: number): boolean {
  const calls = new Set<unknown>();
  for (const line of jsonl.split('\n')) {
    if (!line.includes('"tool_use')) continue; // tool_use and tool_use_id
    let e: { timestamp?: string; message?: { content?: unknown } } | null;
    try {
      e = JSON.parse(line);
    } catch {
      continue; // cut or half-written line
    }
    const blocks = e?.message?.content;
    if (!Array.isArray(blocks)) continue;
    for (const b of blocks) {
      if (b?.type === 'tool_use' && sameCall(tool, detail, b.name, b.input)) calls.add(b.id);
      const rejected =
        b?.type === 'tool_result' &&
        b.is_error &&
        JSON.stringify(b.content ?? '').includes("The user doesn't want to proceed with this tool use");
      if (rejected && calls.has(b.tool_use_id) && Date.parse(e?.timestamp ?? '') >= since) return true;
    }
  }
  return false;
}

/** Returns a check that re-reads the end of the conversation file only when it changed. */
function denialWatcher(file: string, tool: string, detail: string, since: number): () => boolean {
  let seen = -1;
  return () => {
    try {
      const { size } = statSync(file);
      if (size === seen) return false;
      const start = Math.max(0, size - TAIL);
      const denied = deniedIn(readBytes(file, start, size - start).toString('utf8'), tool, detail, since);
      seen = size;
      return denied;
    } catch {
      return false; // no file, or locked: next tick tries again
    }
  };
}

/** False when the pet can't answer this one. Otherwise calls `finish` once, with the output to print ('' = none). */
export function waitForPet(d: HookInput, project: string, now: number, finish: (out: string) => void): boolean {
  if (process.env.BIG_STAR_PET_WORK) return false; // the app itself asks for work it started
  if (d.hook_event_name !== 'PermissionRequest' || !d.tool_name) return false;
  if (d.tool_name === 'AskUserQuestion' && !parseQuestions(d.tool_input)) return false;
  if (!petRunning()) return false;
  const id = `${now}-${process.pid}`;
  const card = makeCard(d, project, id, now);
  const { tool, session, detail } = card;
  addRequest(card);
  const deniedInTerminal = denialWatcher(d.transcript_path ?? '', tool, detail, now);
  const timer = setInterval(() => {
    const answer = readAnswer(id);
    const pending = !answer && hasRequest(id);
    const denied = pending && deniedInTerminal();
    if (pending && !denied && petRunning() && Date.now() - now < WAIT_MS) return;
    clearInterval(timer);
    try {
      removeRequest(id);
      if (denied) {
        const message = '거절 확인, 다음 지시 기다리는 중';
        const event = 'PermissionRequest';
        publishState({ state: 'idle', message, event, tool, project, session, reaction: '', ts: Date.now() });
      }
    } catch {
      // the pet deletes leftovers
    }
    finish(answer ? decisionOutput(answer, d) : '');
  }, 200);
  return true;
}
