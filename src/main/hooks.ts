// Menu "Claude Code 연결" + "컴퓨터 켜면 자동 실행" (SPEC 9).
import { join } from 'node:path';
import { readJson } from '@shared/files';
import { paths } from '@shared/paths';
import { app, dialog } from 'electron';
import { installHooks } from '../installer/install';
import { hookCommand, isConnected, type Settings } from '../installer/settings';

/** Installed: the unpacked copy next to app.asar (plain `node` can't read inside asar). Dev: the esbuild output. */
const appHookPath = (): string =>
  app.isPackaged
    ? join(process.resourcesPath, 'app.asar.unpacked', 'out', 'hook', 'index.cjs')
    : join(app.getAppPath(), 'out', 'hook', 'index.cjs');

export function claudeConnected(): boolean {
  const s = readJson(paths.settings(), null) as Settings | null;
  return !!s && typeof s === 'object' && isConnected(s, hookCommand(appHookPath()));
}

/** Changes the real ~/.claude/settings.json — only ever called from the user's own menu click. */
export function setClaudeConnected(on: boolean): void {
  const r = installHooks(on ? { hookPath: appHookPath() } : { remove: true });
  void dialog.showMessageBox({
    type: r.ok ? 'info' : 'error',
    title: 'big-star-pet',
    message: r.ok ? (on ? 'Claude Code에 연결했어요' : 'Claude Code 연결을 해제했어요') : '연결하지 못했어요',
    detail: r.lines.join('\n'),
  });
}

/** null = not available (dev mode would register the bare electron binary). */
export const autoStart = (): boolean | null => (app.isPackaged ? app.getLoginItemSettings().openAtLogin : null);

export const setAutoStart = (on: boolean): void => app.setLoginItemSettings({ openAtLogin: on });
