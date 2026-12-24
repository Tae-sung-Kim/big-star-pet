// Tray icon + global hide/show shortcut (SPEC 4-2).
import { join } from 'node:path';
import { app, globalShortcut, type Menu, nativeImage, Tray } from 'electron';
import { HIDE_SHORTCUT } from './menu';

let tray: Tray | null = null;

/**
 * Left click toggles, right click pops a freshly built menu.
 * No setContextMenu: on macOS that would open the menu on left click too.
 */
export function createTray(opts: { onClick: () => void; buildMenu: () => Menu }): void {
  const img = nativeImage
    .createFromPath(join(app.getAppPath(), 'resources/icon.png'))
    .resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('big-star-pet');
  tray.on('click', opts.onClick);
  tray.on('right-click', () => tray?.popUpContextMenu(opts.buildMenu()));
}

export function registerShortcut(onPress: () => void): void {
  if (!globalShortcut.register(HIDE_SHORTCUT, onPress)) console.log(`[pet] shortcut ${HIDE_SHORTCUT} is taken`);
}
