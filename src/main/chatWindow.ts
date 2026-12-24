// Chat window: separate normal window, drag by its top bar, resize by its edges (SPEC 5-1, 7).
import { join } from 'node:path';
import { type ChatOpen, IPC, type TermOpenResult } from '@shared/types';
import { app, BrowserWindow, type Rectangle, screen } from 'electron';
import { characterInfo, config, save } from './config';
import { nextInfo } from './next';
import { petWindow } from './petWindow';
import { follow, listSessions, readTail } from './transcript';
import { workRunning } from './work';

let chat: BrowserWindow | null = null;
let quitting = false;
app.on('before-quit', () => {
  quitting = true;
});

const alive = (): BrowserWindow | null => (chat && !chat.isDestroyed() ? chat : null);
export const sendToChat = (channel: string, ...args: unknown[]): void => alive()?.webContents.send(channel, ...args);

/** Left of the pet with bottoms aligned; above the pet if there's no room on the left. Kept on screen. */
function defaultBounds(): Rectangle {
  const p = petWindow()?.getBounds() ?? screen.getPrimaryDisplay().workArea;
  const a = screen.getDisplayMatching(p).workArea;
  const w = Math.min(config.chatW, a.width - 20);
  const h = Math.min(config.chatH, a.height - 20);
  let x = p.x - w - 8;
  let y = p.y + p.height - h;
  if (x < a.x) {
    x = p.x + p.width - w;
    y = p.y - h - 8;
  }
  x = Math.max(a.x + 4, Math.min(x, a.x + a.width - w - 4));
  y = Math.max(a.y + 4, Math.min(y, a.y + a.height - h - 4));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
}

function savedBounds(): Rectangle {
  const { chatX: x, chatY: y, chatW: width, chatH: height } = config;
  if (x === null || y === null) return defaultBounds();
  const onScreen = screen
    .getAllDisplays()
    .some(({ workArea: a }) => x + 40 >= a.x && x + 40 <= a.x + a.width && y + 20 >= a.y && y + 20 <= a.y + a.height);
  return onScreen ? { x, y, width, height } : defaultBounds();
}

function remember(b: Rectangle): void {
  Object.assign(config, { chatX: b.x, chatY: b.y, chatW: b.width, chatH: b.height });
  save();
}

function create(): Promise<void> {
  const win = new BrowserWindow({
    ...savedBounds(),
    show: false,
    frame: false,
    resizable: true,
    minWidth: 300,
    minHeight: 360,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: config.alwaysOnTop,
    backgroundColor: '#fffdf8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  chat = win;
  if (config.alwaysOnTop) win.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log(`[chat] ${e.message}`);
  });

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const rememberSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!win.isDestroyed()) remember(win.getBounds());
    }, 300);
  };
  win.on('moved', rememberSoon);
  win.on('resized', rememberSoon);
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault(); // closing = hiding; only quitting really closes it
    closeChat();
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void win.loadURL(`${devUrl}/chat/index.html`);
  else void win.loadFile(join(__dirname, '../renderer/chat/index.html'));
  return new Promise((resolve) =>
    win.webContents.once('did-finish-load', () => {
      win.webContents.send(IPC.character, characterInfo());
      resolve();
    }),
  );
}

export async function openChat(open: ChatOpen = {}): Promise<void> {
  if (!alive()) await create();
  const w = alive();
  if (!w) return;
  w.show();
  w.focus();
  w.webContents.send(IPC.openChat, open);
}

export function closeChat(): void {
  const w = alive();
  if (!w) return;
  w.hide();
  w.webContents.send(IPC.closeChat);
  stopTerm();
}

export function setChatAlwaysOnTop(on: boolean): void {
  alive()?.setAlwaysOnTop(on, 'floating');
}

/** Chat part of "전체 초기화": default size, next to the pet. */
export function resetChat(): void {
  config.chatW = 380;
  config.chatH = 560;
  const w = alive();
  if (w) {
    const b = defaultBounds();
    w.setBounds(b);
    remember(b);
  } else {
    Object.assign(config, { chatX: null, chatY: null });
    save();
  }
}

// ---------- Code tab: show + follow a terminal conversation ----------
let stopFollow: (() => void) | null = null;
let current: { id: string | null; auto: boolean } | null = null;

function stopTerm(): void {
  stopFollow?.();
  stopFollow = null;
  current = null;
}
export const termClose = stopTerm;

export function termOpen(id: string): TermOpenResult {
  stopTerm();
  const sessions = listSessions();
  const auto = !id || id === 'auto';
  const s = (auto ? sessions[0] : sessions.find((x) => x.id === id)) ?? null;
  current = { id: s?.id ?? null, auto };
  if (!s) return { sessions, session: null, items: [] };
  let tail: ReturnType<typeof readTail>;
  try {
    tail = readTail(s.transcript);
  } catch (e) {
    return { sessions, session: s, items: [], error: String((e as Error).message || e) };
  }
  stopFollow = follow(
    s.transcript,
    tail.pos,
    (items) => sendToChat(IPC.termAppend, { id: s.id, items }),
    () => sendToChat(IPC.termReload),
  );
  return {
    sessions,
    session: s,
    items: tail.items,
    truncated: tail.truncated,
    next: nextInfo(s.id),
    running: workRunning(s.id),
  };
}

const QUIET_MS = 30_000;

/** Auto mode: every 2s while the chat is visible, move to a newer conversation once the shown one goes quiet. */
export function startAutoFollow(): void {
  setInterval(() => {
    const w = alive();
    if (!current?.auto || !w?.isVisible()) return;
    const list = listSessions();
    const latest = list[0];
    if (!latest || latest.id === current.id) return;
    const shown = list.find((s) => s.id === current?.id);
    // two busy terminals must not make the view flip back and forth
    if (!shown || Date.now() - shown.ts > QUIET_MS) sendToChat(IPC.termReload);
  }, 2000);
}
