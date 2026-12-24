// Claude Code hook entry: stdin JSON → ~/.claude-pet/state.json (+ sessions.json).
// Must print nothing, always exit 0, and finish within 3s. Only PermissionRequest may wait and print (permission.ts).
import { writeJsonAtomic } from '@shared/files';
import { paths } from '@shared/paths';
import { buildState, type HookInput } from './decide';
import { clearAnswered, waitForPet } from './permission';
import { recordSession } from './sessions';

const done = (): never => process.exit(0);

/** True when it keeps waiting for the pet's answer. */
function handle(raw: string): boolean {
  let d: HookInput = {};
  try {
    const parsed: unknown = JSON.parse(raw || '{}');
    if (parsed && typeof parsed === 'object') d = parsed as HookInput;
  } catch {
    // broken input → treated as an empty event (ignored below)
  }
  const now = Date.now();
  const state = buildState(d, now, process.argv[2] ?? '');
  if (!state) return false;
  writeJsonAtomic(paths.state(), state);
  if (d.session_id && d.transcript_path) {
    recordSession(
      d.session_id,
      { transcript: d.transcript_path, project: state.project, cwd: d.cwd ?? '', ended: state.event === 'SessionEnd' },
      now,
    );
  }
  clearAnswered(d, now);
  return waitForPet(d, state.project, now, (out) => process.stdout.write(out, done));
}

// Questions the pet itself sends to `claude -p`: the pet shows those states on its own.
if (process.env.CLAUDE_PET_ASK) done();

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
  }
  done();
});
