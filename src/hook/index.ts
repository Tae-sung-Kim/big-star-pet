// Claude Code hook entry: stdin JSON → ~/.big-star-pet/state.json (+ sessions.json).
// Must print nothing, always exit 0, and finish within 3s. Only PermissionRequest may wait and print (permission.ts).
import { takeNext } from '@shared/next';
import { petRunning } from '@shared/requests';
import { publishState } from '@shared/states';
import { buildState, type HookInput } from './decide';
import { clearAnswered, waitForPet } from './permission';
import { recordSession } from './sessions';

const done = (): never => process.exit(0);

let printing = false;
const print = (out: string): void => {
  printing = true;
  process.stdout.write(out, done);
};

const nextOutput = (text: string): string =>
  JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'Stop',
      additionalContext: `The user left this next instruction while you were working. Do it now:\n${text}`,
    },
  });

/** True when it keeps running: waiting for the pet's answer, or printing. */
function handle(raw: string): boolean {
  let d: HookInput = {};
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object') d = parsed as HookInput;
  } catch {
    // broken input → treated as an empty event (ignored below)
  }
  const now = Date.now();
  const state = buildState(d, now);
  if (!state) return false;
  const next = state.event === 'Stop' && petRunning() ? takeNext(state.session) : '';
  if (next) {
    print(nextOutput(next)); // first: nothing below may lose it
    // for the pet this is a new request, not the end
    Object.assign(state, { state: 'thinking', message: '예약한 지시 시작, 생각 중', event: 'UserPromptSubmit' });
  }
  publishState(state);
  if (d.session_id && d.transcript_path) {
    recordSession(
      d.session_id,
      { transcript: d.transcript_path, project: state.project, cwd: d.cwd ?? '', ended: state.event === 'SessionEnd' },
      now,
    );
  }
  clearAnswered(d, now);
  return waitForPet(d, state.project, now, print) || !!next;
}

// Questions the pet itself sends to `claude -p`: the pet shows those states on its own.
if (process.env.BIG_STAR_PET_ASK) done();

const limit = setTimeout(done, 3000).unref(); // if stdin never closes, don't hang Claude Code
let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c: string) => (input += c));
process.stdin.on('error', done);
process.stdin.on('end', () => {
  try {
    if (handle(input)) {
      clearTimeout(limit);
      return;
    }
  } catch {
    // never break Claude Code
    if (printing) return; // exits when written
  }
  done();
});
