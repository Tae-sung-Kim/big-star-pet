// Pet window: create, size/position, show/hide, scale, drag (SPEC 4-1, 4-2).
import { join } from 'node:path';
import { SCALE_MAX, SCALE_MIN } from '@shared/config';
import { type CommitOffer, type IncomingState, IPC, type PermissionCard, type PetSettings } from '@shared/types';
import { BrowserWindow, screen } from 'electron';
import { characterInfo, config, save } from './config';

const W = 220; // window size at scale 1
const H = 250;
const CARD_W = 320; // room for the permission card above the pet
const CARD_H = 580;
const OFFER_H = 440; // the commit card is shorter: cover less of the screen
const CARD_MIN_SCALE = 0.75; // the command must be readable even on a tiny pet

let win: BrowserWindow | null = null;
let requests: PermissionCard[] = [];
let offers: CommitOffer[] = [];
let cardH = 0; // 0 = no card
let pos = { x: 0, y: 0 }; // top-left of the pet-only area; the window is larger while a card shows

const alive = (): BrowserWindow | null => (win && !win.isDestroyed() ? win : null);
export const isPetVisible = (): boolean => alive()?.isVisible() ?? false;

function petSize() {
  const sc = Math.min(SCALE_MAX, Math.max(SCALE_MIN, config.petScale));
  return { w: Math.round(W * sc), h: Math.round(H * sc), sc };
}

/** Window bounds and zoom: the pet area, grown upwards and sideways (but kept on screen) while a card shows. */
function windowBounds() {
  const { w, h, sc } = petSize();
  if (!cardH) return { ...pos, width: w, height: h, zoom: sc };
  const zoom = Math.max(sc, CARD_MIN_SCALE);
  const width = Math.round(CARD_W * zoom);
  const height = Math.round(cardH * zoom);
  const { workArea: a } = screen.getDisplayMatching({ ...pos, width: w, height: h });
  const x = Math.round(pos.x + (w - width) / 2);
  const y = pos.y + h - height;
  return {
    x: Math.max(a.x, Math.min(x, a.x + a.width - width)),
    y: Math.max(a.y, Math.min(y, a.y + a.height - height)),
    width,
    height,
    zoom,
  };
}

function defaultPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  const { w, h } = petSize();
  return { x: workArea.x + workArea.width - w - 24, y: workArea.y + workArea.height - h - 8 };
}

/** Saved position if its center is still on some screen, else the default. */
function startPosition() {
  const { x, y } = config;
  if (x === null || y === null) return defaultPosition();
  const { w, h } = petSize();
  const cx = x + w / 2;
  const cy = y + h / 2;
  const onScreen = screen
    .getAllDisplays()
    .some(({ workArea: a }) => cx >= a.x && cx <= a.x + a.width && cy >= a.y && cy <= a.y + a.height);
  return onScreen ? { x, y } : defaultPosition();
}

function sendToPet(channel: string, ...args: unknown[]): void {
  alive()?.webContents.send(channel, ...args);
}
export const sendState = (s: IncomingState): void => sendToPet(IPC.state, s);
export const sendCharacter = (): void => sendToPet(IPC.character, characterInfo());
export function sendSettings(): void {
  const s: PetSettings = {
    fun: config.fun,
    chatter: config.chatter,
    reactions: config.reactions,
    season: config.season,
  };
  sendToPet(IPC.settings, s);
}

export function createPetWindow(opts: { initialState: () => IncomingState | null }): BrowserWindow {
  pos = startPosition();
  const { x, y } = pos;
  const { w, h } = petSize();
  win = new BrowserWindow({
    width: w,
    height: h,
    x,
    y,
    show: false,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: config.alwaysOnTop,
    acceptFirstMouse: true, // macOS: the first click on the card's buttons counts
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  if (config.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // renderer errors in the terminal (handy while developing)
  win.webContents.on('console-message', (e) => {
    if (e.level === 'error' || e.level === 'warning') console.log(`[pet] ${e.message}`);
  });
  win.webContents.on('render-process-gone', (_e, d) => console.log(`[pet] renderer gone: ${d.reason}`));

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) void win.loadURL(`${devUrl}/pet/index.html`);
  else void win.loadFile(join(__dirname, '../renderer/pet/index.html'));

  win.webContents.on('did-finish-load', () => {
    const w = alive();
    if (!w) return;
    w.webContents.setZoomFactor(windowBounds().zoom);
    sendCharacter();
    sendSettings();
    sendToPet(IPC.requests, requests);
    sendToPet(IPC.offers, offers);
    const s = opts.initialState();
    if (s) sendState(s);
    showPet(); // always appear when the app starts
  });
  // an unplugged monitor must not leave the pet off screen
  screen.on('display-removed', () => {
    pos = startPosition();
    layout();
  });
  return win;
}

export function showPet(): void {
  const w = alive();
  if (!w) return;
  w.showInactive();
}

export function hidePet(): void {
  alive()?.hide();
}

export const togglePet = (): void => (isPetVisible() ? hidePet() : showPet());

function layout(): void {
  const w = alive();
  if (!w) return;
  const { zoom, ...bounds } = windowBounds();
  w.setResizable(true);
  w.setBounds(bounds);
  w.setResizable(false);
  w.webContents.setZoomFactor(zoom);
}

function moveTo(x: number, y: number): void {
  pos = { x, y };
  layout();
  config.x = x;
  config.y = y;
  save();
}

export function setRequests(list: PermissionCard[]): void {
  requests = list;
  fitCard();
  sendToPet(IPC.requests, list);
}

export function setOffers(list: CommitOffer[]): void {
  offers = list;
  fitCard();
  sendToPet(IPC.offers, list);
}

function fitCard(): void {
  const h = requests.length ? CARD_H : offers.length ? OFFER_H : 0;
  if (h === cardH) return;
  stopDrag(); // the drag loop keeps the old window size
  cardH = h;
  layout();
}

/** Resize keeping the feet (bottom center) in place. */
export function setPetScale(sc: number): void {
  if (!alive()) return;
  const old = petSize();
  config.petScale = Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, sc)) * 100) / 100;
  const { w: nw, h: nh } = petSize();
  moveTo(Math.round(pos.x + (old.w - nw) / 2), pos.y + old.h - nh);
}

export const stepPetScale = (dir: number): void => setPetScale(config.petScale + (dir > 0 ? 0.05 : -0.05));

/** Pet part of "전체 초기화": default size and position, then show. */
export function resetPet(): void {
  config.petScale = 0.75;
  const { x, y } = defaultPosition();
  moveTo(x, y);
  showPet();
}

export function setPetAlwaysOnTop(on: boolean): void {
  alive()?.setAlwaysOnTop(on, 'screen-saver');
}

export function openPetDevTools(): void {
  alive()?.webContents.openDevTools({ mode: 'detach' });
}

export const petWindow = (): BrowserWindow | null => alive();

// ---------- drag: main follows the cursor every 10ms (works on Windows + macOS) ----------
let dragTimer: ReturnType<typeof setInterval> | undefined;
let dragSafety: ReturnType<typeof setTimeout> | undefined;

export function startDrag(): void {
  const w = alive();
  if (!w) return;
  const cursor = screen.getCursorScreenPoint();
  const b = w.getBounds();
  const offX = cursor.x - b.x;
  const offY = cursor.y - b.y;
  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    const cur = alive();
    if (!cur) return stopDrag();
    const p = screen.getCursorScreenPoint();
    // setBounds with a fixed size: plain setPosition can grow transparent windows on scaled displays
    cur.setBounds({ x: Math.round(p.x - offX), y: Math.round(p.y - offY), width: b.width, height: b.height });
  }, 10);
  clearTimeout(dragSafety);
  dragSafety = setTimeout(stopDrag, 30_000); // never follow forever
}

export function stopDrag(): void {
  if (!dragTimer) return;
  clearInterval(dragTimer);
  clearTimeout(dragSafety);
  dragTimer = undefined;
  const w = alive();
  if (!w) return;
  const b = w.getBounds();
  const { w: pw, h: ph } = petSize();
  pos = { x: Math.round(b.x + (b.width - pw) / 2), y: b.y + b.height - ph };
  config.x = pos.x;
  config.y = pos.y;
  save();
}
