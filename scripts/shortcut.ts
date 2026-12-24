// pnpm run shortcut: desktop shortcut that starts the pet from this folder without a terminal (source installs).
// Installed apps don't need this: the installer makes its own shortcuts.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const NAME = 'big-star-pet';
const appDir = resolve('.'); // pnpm runs scripts from the project root
// in plain node, the electron package exports the path of the Electron binary
const electronBin = createRequire(join(appDir, 'package.json'))('electron') as string;

function run(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`✖ 실패: ${(r.stderr || r.error?.message || '').trim()}`);
    process.exit(1);
  }
  return (r.stdout || '').trim();
}

function windows(): void {
  const ps = (s: string) => s.replace(/'/g, "''");
  const desktop = run('powershell', ['-NoProfile', '-Command', "[Environment]::GetFolderPath('Desktop')"]);
  const lnk = join(desktop, `${NAME}.lnk`);
  const script = [
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${ps(lnk)}')`,
    `$s.TargetPath = '${ps(electronBin)}'`,
    `$s.Arguments = '"${ps(appDir)}"'`,
    `$s.WorkingDirectory = '${ps(appDir)}'`,
    `$s.IconLocation = '${ps(join(appDir, 'resources', 'icon.ico'))}'`,
    `$s.Description = 'Claude Code desktop pet'`,
    '$s.Save()',
  ].join('; ');
  run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script]);
  console.log(`✔ 바탕화면 바로가기를 만들었어요: ${lnk}`);
}

function mac(): void {
  const app = join(homedir(), 'Applications', `${NAME}.app`);
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  mkdirSync(dirname(app), { recursive: true });
  rmSync(app, { recursive: true, force: true });
  run('osacompile', [
    '-o',
    app,
    '-e',
    `do shell script ${JSON.stringify(`${q(electronBin)} ${q(appDir)} > /dev/null 2>&1 &`)}`,
  ]);
  // pet icon instead of the AppleScript one (best effort)
  const iconset = join(tmpdir(), 'bigstarpet.iconset');
  rmSync(iconset, { recursive: true, force: true });
  mkdirSync(iconset);
  for (const s of [16, 32, 128]) {
    spawnSync('sips', [
      '-z',
      `${s}`,
      `${s}`,
      join(appDir, 'resources', 'icon.png'),
      '--out',
      join(iconset, `icon_${s}x${s}.png`),
    ]);
  }
  spawnSync('iconutil', ['-c', 'icns', iconset, '-o', join(app, 'Contents', 'Resources', 'applet.icns')]);
  spawnSync('touch', [app]);

  const desk = join(homedir(), 'Desktop', `${NAME}.app`);
  rmSync(desk, { recursive: true, force: true });
  symlinkSync(app, desk);
  console.log(`✔ 앱을 만들었어요: ${app}`);
  console.log(`✔ 바탕화면 바로가기를 만들었어요: ${desk}`);
  console.log('  → Launchpad / Spotlight에서 "big-star-pet"으로 찾을 수도 있어요');
}

if (!existsSync(electronBin)) {
  console.error('✖ Electron 실행 파일이 없어요. 먼저 pnpm install 을 실행해 주세요.');
  process.exit(1);
}
if (process.platform === 'win32') windows();
else if (process.platform === 'darwin') mac();
else {
  console.error('Windows / macOS만 지원해요');
  process.exit(1);
}
console.log('  → 더블클릭하면 터미널 없이 펫이 켜져요. 코드를 고친 뒤에는 pnpm build 를 다시 해 주세요.');
