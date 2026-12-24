// pnpm release: zips for sharing, in dist/
//   big-star-pet-<ver>.zip         installer(s) built on this OS + INSTALL.md + README.md
//   big-star-pet-<ver>-source.zip  what's needed to `pnpm install && pnpm dist` on another OS (no node_modules/out/reference)
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve('.'); // pnpm runs scripts from the project root
const dist = join(root, 'dist');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { version: string };

const INSTALLERS = ['big-star-pet Setup.exe', 'big-star-pet.dmg'];
const SOURCE = [
  'src',
  'scripts',
  'tests',
  'resources',
  'docs',
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'tsconfig.base.json',
  'tsconfig.node.json',
  'tsconfig.web.json',
  'electron.vite.config.mts',
  'vitest.config.mts',
  'electron-builder.yml',
  'biome.json',
  '.gitignore',
  'README.md',
  'INSTALL.md',
];

// bsdtar writes zip from the .zip extension (built into Windows 10+ and macOS). Git Bash's GNU tar can't, so use System32's.
const TAR = process.platform === 'win32' ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

function zip(out: string, cwd: string, files: string[]): void {
  rmSync(out, { force: true });
  const r = spawnSync(TAR, ['-a', '-c', '-f', out, ...files], { cwd, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`tar failed (${r.status ?? r.error?.message})`);
  console.log(`✔ ${out}`);
}

const found = INSTALLERS.filter((f) => existsSync(join(dist, f)));
if (!found.length) {
  console.error('✖ dist/에 설치 파일이 없어요. 먼저 pnpm dist 를 실행해 주세요.');
  process.exit(1);
}

const stage = join(dist, 'release');
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const f of [...found.map((n) => join(dist, n)), join(root, 'INSTALL.md'), join(root, 'README.md')]) {
  copyFileSync(f, join(stage, f.split(/[\\/]/).pop() as string));
}
zip(join(dist, `big-star-pet-${version}.zip`), stage, [...found, 'INSTALL.md', 'README.md']);
rmSync(stage, { recursive: true, force: true });

zip(
  join(dist, `big-star-pet-${version}-source.zip`),
  root,
  SOURCE.filter((f) => existsSync(join(root, f))),
);
