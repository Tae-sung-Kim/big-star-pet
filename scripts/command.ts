// pnpm run show | hide | toggle | reset: leaves a command for the running pet (main polls command.json).
import { writeJsonAtomic } from '../src/shared/files';
import { paths } from '../src/shared/paths';

const COMMANDS = ['show', 'hide', 'toggle', 'reset'];
const cmd = process.argv[2] ?? 'show';
if (!COMMANDS.includes(cmd)) {
  console.error(`✖ 모르는 명령: ${cmd} (${COMMANDS.join(' / ')})`);
  process.exit(1);
}
writeJsonAtomic(paths.command(), { cmd, ts: Date.now() });
console.log(`→ 펫에게 "${cmd}" 보냄 (펫이 켜져 있어야 반응함)`);
