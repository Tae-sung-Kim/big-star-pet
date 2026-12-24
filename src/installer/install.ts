// setup / remove: backs up and rewrites ~/.claude/settings.json. Also used by the app menu (Phase 6).
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { readJson, writeJsonAtomic } from '@shared/files';
import { paths } from '@shared/paths';
import { applyHooks, hookCommand, restoreStatusLine, type Settings } from './settings';

export interface InstallResult {
  ok: boolean;
  lines: string[];
}

export function installHooks(opts: { remove?: boolean; hookPath?: string; now?: Date }): InstallResult {
  const file = paths.settings();
  const dir = dirname(file);
  const lines: string[] = [];
  const fail = (msg: string): InstallResult => ({ ok: false, lines: [...lines, `✖ ${msg}`] });
  if (!opts.remove && !opts.hookPath) return fail('hook 파일 경로가 없어요.');

  let settings: Settings = {};
  let mode: number | undefined; // keep the file's permissions: it may hold API keys
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8');
    try {
      const parsed: unknown = raw.trim() ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      settings = parsed as Settings;
    } catch {
      return fail(`${file} 가 올바른 JSON이 아니라서 건드리지 않았어요. 먼저 고쳐 주세요.`);
    }
    mode = statSync(file).mode & 0o777;
  } else {
    mkdirSync(dir, { recursive: true });
  }

  const before = mode === undefined ? null : JSON.stringify(settings);
  const command = opts.hookPath ? hookCommand(opts.hookPath) : undefined;
  let next = applyHooks(settings, { remove: opts.remove, command });

  const backups = readdirSync(dir)
    .filter((f) => f.startsWith('settings.json.bak-'))
    .sort()
    .map((f) => readJson(join(dir, f)));
  const sl = restoreStatusLine(next, backups);
  next = sl.settings;
  const changed = JSON.stringify(next) !== before;
  if (changed && before !== null) {
    const stamp = (opts.now ?? new Date()).toISOString().replace(/[:.]/g, '-');
    const backup = `${file}.bak-${stamp}`;
    copyFileSync(file, backup);
    lines.push(`• 백업: ${backup}`);
  }
  if (sl.action === 'restored') lines.push(`• 원래 쓰던 statusLine 복원: ${next.statusLine?.command ?? ''}`);
  if (sl.action === 'removed') lines.push('• 펫이 바꿨던 statusLine 제거');

  // realpath: keep a symlinked settings.json a symlink
  if (changed) writeJsonAtomic(existsSync(file) ? realpathSync(file) : file, next, 2, mode);

  if (opts.remove) {
    lines.push(`✔ 펫 hooks 제거 완료: ${file}`);
  } else {
    lines.push(`✔ 펫 hooks 설치 완료: ${file}`, `  hook 명령: ${command}`);
    lines.push('  → 이미 켜져 있는 Claude Code는 껐다 다시 켜야 적용돼요.');
  }
  return { ok: true, lines };
}

/** Dev hook built by `pnpm run build:hook` (pnpm runs scripts from the project root). */
export const devHookPath = (): string => resolve('out/hook/index.cjs');

// CLI: pnpm run setup / pnpm run remove
if (/[\\/]installer[\\/]install\.ts$/.test(process.argv[1] ?? '')) {
  const remove = process.argv.includes('--remove');
  const r = installHooks({ remove, hookPath: remove ? undefined : devHookPath() });
  for (const l of r.lines) (r.ok ? console.log : console.error)(l);
  process.exitCode = r.ok ? 0 : 1;
}
