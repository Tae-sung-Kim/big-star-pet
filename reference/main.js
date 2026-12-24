// Electron main process: transparent always-on-top pet window
const { app, BrowserWindow, ipcMain, screen, Menu, Tray, nativeImage, globalShortcut, dialog, shell, clipboard, Notification, powerMonitor } = require('electron');
const { spawn, execSync } = require('child_process');
const transcript = require('./transcript');
const path = require('path');
const fs = require('fs');
const os = require('os');

const STATE_DIR = path.join(os.homedir(), '.claude-pet');
const STATE_FILE = path.join(STATE_DIR, 'state.json');
const CONFIG_FILE = path.join(STATE_DIR, 'config.json');
const CHARACTERS = [
  ['tofu', '두부 (두부)'],
  ['potato', '감자 (감자)'],
  ['mug', '라떼 (커피잔)'],
  ['booger', '코딱이 (코딱지)'],
  ['poop', '뿌직이 (똥)'],
  ['sock', '킁킁이 (냄새나는 양말)'],
];
const W = 220; // pet window size at scale 1
const H = 250;
const SCALES = [['작게', 0.55], ['보통', 0.75], ['크게', 1.0]];
const SCALE_MIN = 0.4;
const SCALE_MAX = 1.4;
const HIDE_SHORTCUT = 'CommandOrControl+Alt+M'; // Ctrl+Alt+M (Win) / Cmd+Option+M (Mac)

let win = null;
let tray = null;
let dragTimer = null;
let lastState = null;
let chatWin = null;
let config = {
  x: null, y: null, alwaysOnTop: true, popOnAlert: true, hidden: false,
  character: 'tofu', petScale: 0.75, fun: true, chatter: true, notify: true, reactions: true, season: true,
  chatX: null, chatY: null, chatW: 380, chatH: 560,
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
}
// running "pnpm start" again while it's already open -> just show the pet
app.on('second-instance', () => showPet());

const COMMAND_FILE = path.join(STATE_DIR, 'command.json');

// ---------- config (remembers position / options) ----------
function loadConfig() {
  try { config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) }; } catch (_) {}
  if (!CHARACTERS.some(([id]) => id === config.character)) config.character = 'tofu';
}
function saveConfig() {
  try { fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch (_) {}
}

function readState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (_) { return null; }
}

function petSize() {
  const sc = Math.min(SCALE_MAX, Math.max(SCALE_MIN, config.petScale || 0.75));
  return { w: Math.round(W * sc), h: Math.round(H * sc), sc };
}

function defaultPosition() {
  const { workArea } = screen.getPrimaryDisplay();
  const { w, h } = petSize();
  return { x: workArea.x + workArea.width - w - 24, y: workArea.y + workArea.height - h - 8 };
}

// keep the saved position only if it is still on some screen
function startPosition() {
  if (config.x == null || config.y == null) return defaultPosition();
  const { w, h } = petSize();
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    config.x + w / 2 >= a.x && config.x + w / 2 <= a.x + a.width &&
    config.y + h / 2 >= a.y && config.y + h / 2 <= a.y + a.height);
  return onScreen ? { x: config.x, y: config.y } : defaultPosition();
}

// ---------- show / hide ----------
function showPet() {
  if (!win) return;
  win.showInactive();
  config.hidden = false;
  saveConfig();
  refreshMenus();
}
function hidePet() {
  if (!win) return;
  win.hide();
  config.hidden = true;
  saveConfig();
  refreshMenus();
}
function togglePet() {
  if (!win) return;
  win.isVisible() ? hidePet() : showPet();
}

function resetPosition() {
  const { x, y } = defaultPosition();
  win.setPosition(x, y);
  config.x = x; config.y = y; saveConfig();
  showPet();
}

function lastSignalLabel() {
  if (!lastState || !lastState.ts) return '마지막 신호: 아직 없음';
  const sec = Math.round((Date.now() - lastState.ts) / 1000);
  const ago = sec < 60 ? `${sec}초 전` : sec < 3600 ? `${Math.round(sec / 60)}분 전` : `${Math.round(sec / 3600)}시간 전`;
  return `마지막 신호: ${ago} (${lastState.event || lastState.state})`;
}

function buildMenu() {
  const visible = win && win.isVisible();
  const check = (label, key, after) => ({
    label, type: 'checkbox', checked: config[key] !== false,
    click: (i) => { config[key] = i.checked; saveConfig(); if (after) after(i.checked); },
  });
  return Menu.buildFromTemplate([
    { label: lastSignalLabel(), enabled: false },
    { type: 'separator' },
    { label: '질문하기 (캐릭터 더블클릭)', click: () => { showPet(); openChat(); } },
    { label: 'Claude 새 채팅 열기', click: () => openGeneral('') },
    { type: 'separator' },
    {
      label: '캐릭터',
      submenu: [
        ...CHARACTERS.map(([id, label]) => ({
          label, type: 'radio', checked: config.character === id,
          click: () => { config.character = id; saveConfig(); sendAll('character', id); refreshMenus(); },
        })),
        { type: 'separator' },
        ...SCALES.map(([label, sc]) => ({
          label: `크기: ${label}`, type: 'radio', checked: Math.abs((config.petScale || 0.75) - sc) < 0.01, click: () => setPetScale(sc),
        })),
      ],
    },
    {
      label: '설정',
      submenu: [
        check('끝나거나 허락 필요하면 알림 (소리)', 'notify'),
        check('숨겨도 확인 필요하면 나타나기', 'popOnAlert'),
        { type: 'separator' },
        check('웃긴 소품 (야근 머리띠, 선글라스…)', 'fun', sendSettings),
        check('커밋·테스트 리액션', 'reactions', sendSettings),
        check('시즌 코스튬 (산타 모자 등)', 'season', sendSettings),
        check('심심할 때 혼잣말', 'chatter', sendSettings),
        { type: 'separator' },
        check('항상 위에 표시', 'alwaysOnTop', (on) => {
          win.setAlwaysOnTop(on, 'screen-saver');
          if (chatWin) chatWin.setAlwaysOnTop(on, 'floating');
        }),
        { label: '개발자 도구 열기', click: () => win.webContents.openDevTools({ mode: 'detach' }) },
      ],
    },
    { type: 'separator' },
    { label: visible ? '숨기기' : '보이기', accelerator: HIDE_SHORTCUT, click: togglePet },
    { label: '전체 초기화 (크기·위치)', click: resetAll },
    { label: '종료', click: () => app.quit() },
  ]);
}

function refreshMenus() {
  if (tray) tray.setContextMenu(buildMenu());
}

function createTray() {
  let img = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  img = img.resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('Claude Pet');
  tray.on('click', togglePet);           // Windows: left click toggles
  tray.on('right-click', () => tray.popUpContextMenu(buildMenu()));
  refreshMenus();
}

function createWindow() {
  const { x, y } = startPosition();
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
    skipTaskbar: true,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (config.alwaysOnTop) win.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  // show renderer logs / errors in the terminal (handy for debugging)
  win.webContents.on('console-message', (...args) => {
    const e = args[0] && typeof args[0] === 'object' && 'message' in args[0] ? args[0] : null;
    const level = e ? e.level : args[1];
    const message = e ? e.message : args[2];
    if (level === 'error' || level === 'warning' || level >= 2 || /\[pet\]/.test(message)) {
      console.log(`[renderer] ${message}`);
    }
  });
  win.webContents.on('preload-error', (_e, p, err) => console.log(`[preload error] ${p}: ${err}`));
  win.webContents.on('render-process-gone', (_e, d) => console.log(`[renderer gone] ${d.reason}`));
  if (process.env.PET_DEBUG) win.webContents.openDevTools({ mode: 'detach' });

  win.loadFile('index.html');
  win.webContents.on('did-finish-load', () => {
    const s = readState();
    win.webContents.setZoomFactor(petSize().sc);
    win.webContents.send('character', config.character);
    sendSettings();
    if (s) { lastState = s; win.webContents.send('state', { ...s, initial: true }); }
    win.showInactive(); // always appear when the app starts
    config.hidden = false;
    saveConfig();
    refreshMenus();
  });
}

if (process.platform === 'win32') app.setAppUserModelId(process.execPath); // lets Windows show notifications

app.whenReady().then(() => {
  if (app.dock) app.dock.hide(); // no Dock icon on macOS
  fixPath();
  fs.mkdirSync(STATE_DIR, { recursive: true });
  loadConfig();
  createWindow();
  createTray();
  globalShortcut.register(HIDE_SHORTCUT, togglePet);

  // poll the state file every 250ms and compare its timestamp.
  // (fs.watchFile can miss changes on Windows, so read the content directly)
  let seenTs = lastState ? lastState.ts : 0;
  let seenCmdTs = Date.now();
  setInterval(() => {

    // commands from "pnpm run show / hide / toggle"
    try {
      const c = JSON.parse(fs.readFileSync(COMMAND_FILE, 'utf8'));
      if (c.ts && c.ts > seenCmdTs) {
        seenCmdTs = c.ts;
        if (c.cmd === 'show') showPet();
        else if (c.cmd === 'hide') hidePet();
        else if (c.cmd === 'toggle') togglePet();
        else if (c.cmd === 'reset') resetAll();
      }
    } catch (_) {}

    const s = readState();
    if (!s || !s.ts || s.ts === seenTs || !win || win.isDestroyed()) return;
    seenTs = s.ts;
    lastState = s;
    win.webContents.send('state', s);
    maybeNotify(s);
    if (!win.isVisible() && config.popOnAlert && (s.state === 'waiting' || s.state === 'done')) {
      win.showInactive(); // pop up when Claude needs you, even if hidden
    }
    refreshMenus();
  }, 250);
});

// ---------- dragging: main process follows the mouse cursor ----------
ipcMain.on('drag-start', () => {
  if (!win) return;
  const cursor = screen.getCursorScreenPoint();
  const [wx, wy] = win.getPosition();
  const offX = cursor.x - wx;
  const offY = cursor.y - wy;
  clearInterval(dragTimer);
  dragTimer = setInterval(() => {
    if (!win || win.isDestroyed()) return clearInterval(dragTimer);
    const p = screen.getCursorScreenPoint();
    win.setPosition(Math.round(p.x - offX), Math.round(p.y - offY));
  }, 10);
  // safety: never follow forever
  clearTimeout(dragSafety);
  dragSafety = setTimeout(() => stopDrag(), 30000);
});
let dragSafety = null;

function stopDrag() {
  if (!dragTimer) return;
  clearInterval(dragTimer);
  dragTimer = null;
  if (win && !win.isDestroyed()) {
    const [x, y] = win.getPosition();
    config.x = x; config.y = y;
    saveConfig();
  }
}
ipcMain.on('drag-end', stopDrag);

ipcMain.on('menu', () => {
  if (!win) return;
  buildMenu().popup({ window: win });
});
ipcMain.on('hide', hidePet);

app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', (e) => e.preventDefault()); // keep running in tray

// ======================================================================
// Ask the pet: runs "claude -p" (Claude Code, headless) and shows the answer
// ======================================================================
let askProc = null;
let askSession = null;
let askBase = null; // terminal session the current pet conversation was branched from
let generalSession = null; // Claude tab conversation
const GENERAL_DIR = path.join(STATE_DIR, 'general');
const GENERAL_PROMPT = 'You are chatting through a small desktop pet window, not working on code. Answer like a friendly general assistant in the user\'s language. Keep answers concise and readable. Use web search when the question needs current information. Do not create or edit files.';

// apps started from a shortcut / Finder don't get your terminal PATH,
// so add the usual places where "claude" and "node" live
function fixPath() {
  const sep = process.platform === 'win32' ? ';' : ':';
  const extra = [];
  const home = os.homedir();
  if (process.platform === 'win32') {
    extra.push(path.join(home, '.local', 'bin'), path.join(process.env.APPDATA || '', 'npm'));
  } else {
    try {
      const shell = process.env.SHELL || '/bin/zsh';
      const p = execSync(`${shell} -ilc 'printf "%s" "$PATH"'`, { timeout: 3000, encoding: 'utf8' });
      if (p) extra.push(...p.split(':'));
    } catch (_) {}
    extra.push(path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin', path.join(home, '.npm-global', 'bin'));
  }
  const cur = (process.env.PATH || '').split(sep);
  process.env.PATH = [...new Set([...cur, ...extra].filter(Boolean))].join(sep);
}

function askCwd() {
  return os.homedir(); // Code tab uses the terminal conversation's folder; this is only the fallback
}


ipcMain.on('chat-open', () => openChat());
ipcMain.on('chat-close', () => closeChat());
ipcMain.on('ask-new', (_e, kind) => {
  if (kind === 'general') generalSession = null;
  else { askSession = null; askBase = null; }
});

ipcMain.handle('ask', (_e, question, opts = {}) => new Promise((resolve) => {
  if (askProc) return resolve({ ok: false, error: '아직 이전 질문에 답하는 중이야' });

  const isWin = process.platform === 'win32';
  const safe = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);
  const general = opts.kind === 'general';
  const args = ['-p', '--output-format', 'json'];
  let cwd = askCwd();

  if (general) {
    // Claude tab: plain chat in an empty folder, only web tools allowed
    fs.mkdirSync(GENERAL_DIR, { recursive: true });
    cwd = GENERAL_DIR;
    args.push('--allowedTools', 'WebSearch,WebFetch', '--append-system-prompt', GENERAL_PROMPT);
    if (safe(generalSession)) args.push('--resume', generalSession);
  } else {
    // Code tab: branch off the terminal conversation so Claude knows everything said there
    const base = safe(opts.forkFrom) ? transcript.listSessions().find((x) => x.id === opts.forkFrom) : null;
    if (base) {
      if (askBase !== base.id) { askSession = null; askBase = base.id; }
      if (base.cwd && fs.existsSync(base.cwd)) cwd = base.cwd; // conversations are stored per folder
      if (safe(askSession)) args.push('--resume', askSession);
      else args.push('--resume', base.id, '--fork-session');
    } else {
      if (askBase) { askSession = null; askBase = null; }
      if (safe(askSession)) args.push('--resume', askSession);
    }
  }
  // only our own fixed strings go on the command line (the question goes through stdin)
  const cmd = 'claude ' + args.map((a) => (/[\s"']/.test(a) ? `"${a.replace(/"/g, '')}"` : a)).join(' ');

  // the question goes through stdin, never through the command line
  const p = isWin
    ? spawn(cmd, { cwd, shell: true, windowsHide: true, env: { ...process.env, CLAUDE_PET_ASK: '1' } })
    : spawn('claude', args, { cwd, env: { ...process.env, CLAUDE_PET_ASK: '1' } });
  askProc = p;

  let out = '';
  let err = '';
  p.stdout.on('data', (d) => (out += d));
  p.stderr.on('data', (d) => (err += d));

  const killer = setTimeout(() => killAsk(), 5 * 60000);
  const finish = (result) => {
    clearTimeout(killer);
    askProc = null;
    resolve(result);
  };

  p.on('error', (e) => finish({
    ok: false,
    error: e.code === 'ENOENT' ? '"claude" 명령을 못 찾았어. 터미널에서 claude 가 실행되는지 확인해줘.' : String(e.message || e),
  }));

  p.on('close', (code) => {
    if (p.killedByUser) return finish({ ok: false, error: '취소했어' });
    // the last JSON line is the result
    const line = out.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
    try {
      const j = JSON.parse(line);
      if (j.session_id) {
        if (general) generalSession = j.session_id;
        else askSession = j.session_id;
        transcript.rememberPetSession(j.session_id);
      }
      if (j.is_error) return finish({ ok: false, error: j.result || j.subtype || '에러가 났어' });
      return finish({ ok: true, text: String(j.result || '').trim(), cost: j.total_cost_usd, sessionId: general ? null : (j.session_id || askSession) });
    } catch (_) {
      const msg = (err || out).trim();
      if (code !== 0 && /not recognized|command not found|찾을 수 없/.test(msg)) {
        return finish({ ok: false, error: '"claude" 명령을 못 찾았어. 터미널에서 claude 가 실행되는지 확인해줘.' });
      }
      return finish(code === 0 && out.trim()
        ? { ok: true, text: out.trim() }
        : { ok: false, error: msg.slice(0, 400) || `종료 코드 ${code}` });
    }
  });

  p.stdin.write(String(question));
  p.stdin.end();
}));

function killAsk() {
  if (!askProc) return;
  askProc.killedByUser = true;
  if (process.platform === 'win32') {
    try { execSync(`taskkill /pid ${askProc.pid} /T /F`, { stdio: 'ignore' }); } catch (_) {}
  } else {
    try { askProc.kill('SIGTERM'); } catch (_) {}
  }
}
ipcMain.on('ask-cancel', killAsk);
app.on('before-quit', killAsk);

// ======================================================================
// General questions -> Claude app / claude.ai (opens with the question filled in)
// ======================================================================
function hasDesktopApp() {
  try { return !!app.getApplicationNameForProtocol('claude://'); } catch (_) { return false; }
}


async function openGeneral(question) {
  const q = String(question || '').trim();
  if (q) clipboard.writeText(q); // backup: paste it if the box is empty
  const useDesktop = hasDesktopApp(); // desktop app if installed, otherwise the web
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  const url = useDesktop ? `claude://claude.ai/new${qs}` : `https://claude.ai/new${qs}`;
  try {
    await shell.openExternal(url);
    return { ok: true, where: useDesktop ? 'Claude 앱' : '웹 브라우저' };
  } catch (e) {
    if (useDesktop) {
      await shell.openExternal(`https://claude.ai/new${qs}`);
      return { ok: true, where: '웹 브라우저' };
    }
    return { ok: false, error: String(e.message || e) };
  }
}
ipcMain.handle('open-general', (_e, q) => openGeneral(q));
ipcMain.on('copy', (_e, text) => clipboard.writeText(String(text || '')));

// ======================================================================
// "터미널" tab: show the Claude Code conversation running in your terminal
// ======================================================================
let termStop = null;
let termCurrent = null; // { id, auto }

function stopTerm() {
  if (termStop) termStop();
  termStop = null;
}

function openTerm(id) {
  stopTerm();
  const sessions = transcript.listSessions();
  const auto = !id || id === 'auto';
  const s = auto ? sessions[0] : sessions.find((x) => x.id === id);
  termCurrent = { id: s ? s.id : null, auto };
  if (!s) return { sessions, session: null, items: [] };
  let tail;
  try { tail = transcript.readTail(s.transcript); } catch (e) { return { sessions, session: s, items: [], error: String(e.message || e) }; }
  termStop = transcript.follow(
    s.transcript,
    tail.pos,
    (items) => { if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send('term-append', { id: s.id, items }); },
    () => { if (chatWin && !chatWin.isDestroyed()) chatWin.webContents.send('term-reload'); },
  );
  return { sessions, session: s, items: tail.items, truncated: tail.truncated };
}

ipcMain.handle('term-sessions', () => transcript.listSessions());
ipcMain.handle('term-open', (_e, id) => openTerm(id));
ipcMain.on('term-close', () => { stopTerm(); termCurrent = null; });

// in "auto" mode, jump to a newer session when one starts
setInterval(() => {
  if (!termCurrent || !termCurrent.auto || !chatWin || chatWin.isDestroyed() || !chatWin.isVisible()) return;
  const latest = transcript.listSessions()[0];
  if (latest && latest.id !== termCurrent.id) chatWin.webContents.send('term-reload');
}, 2000);

// ======================================================================
// Chat window: a separate, normal window (drag by its top bar, resize by its edges)
// ======================================================================
function sendAll(ch, ...args) {
  for (const w of [win, chatWin]) if (w && !w.isDestroyed()) w.webContents.send(ch, ...args);
}

function chatDefaultBounds() {
  const p = win.getBounds();
  const disp = screen.getDisplayMatching(p).workArea;
  const w = Math.min(config.chatW || 380, disp.width - 20);
  const h = Math.min(config.chatH || 560, disp.height - 20);
  // to the left of the pet, bottoms aligned; if no room, above it
  let x = p.x - w - 8;
  let y = p.y + p.height - h;
  if (x < disp.x) { x = p.x + p.width - w; y = p.y - h - 8; }
  x = Math.max(disp.x + 4, Math.min(x, disp.x + disp.width - w - 4));
  y = Math.max(disp.y + 4, Math.min(y, disp.y + disp.height - h - 4));
  return { x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) };
}

function savedChatBounds() {
  if (config.chatX == null || config.chatY == null) return chatDefaultBounds();
  const b = { x: config.chatX, y: config.chatY, width: config.chatW || 380, height: config.chatH || 560 };
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    b.x + 40 >= a.x && b.x + 40 <= a.x + a.width && b.y + 20 >= a.y && b.y + 20 <= a.y + a.height);
  return onScreen ? b : chatDefaultBounds();
}

function createChatWindow() {
  chatWin = new BrowserWindow({
    ...savedChatBounds(),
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
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  if (config.alwaysOnTop) chatWin.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') chatWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  chatWin.webContents.on('console-message', (...args) => {
    const e = args[0] && typeof args[0] === 'object' && 'message' in args[0] ? args[0] : null;
    const level = e ? e.level : args[1];
    const message = e ? e.message : args[2];
    if (level === 'error' || level === 'warning' || level >= 2) console.log(`[chat] ${message}`);
  });

  let saveTimer = null;
  const remember = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (!chatWin || chatWin.isDestroyed()) return;
      const b = chatWin.getBounds();
      Object.assign(config, { chatX: b.x, chatY: b.y, chatW: b.width, chatH: b.height });
      saveConfig();
    }, 300);
  };
  chatWin.on('moved', remember);
  chatWin.on('resized', remember);
  chatWin.on('close', (e) => { if (!app.isQuitting) { e.preventDefault(); closeChat(); } });

  chatWin.loadFile('chat.html');
  return new Promise((resolve) => chatWin.webContents.once('did-finish-load', () => {
    chatWin.webContents.send('character', config.character);
    resolve();
  }));
}

async function openChat() {
  if (!chatWin || chatWin.isDestroyed()) await createChatWindow();
  chatWin.show();
  chatWin.focus();
  chatWin.webContents.send('open-chat', '');
}

function closeChat() {
  if (!chatWin || chatWin.isDestroyed()) return;
  chatWin.hide();
  chatWin.webContents.send('close-chat');
  stopTerm();
  termCurrent = null;
}

function resetChatPosition() {
  if (!chatWin || chatWin.isDestroyed()) return;
  const b = chatDefaultBounds();
  chatWin.setBounds(b);
  Object.assign(config, { chatX: b.x, chatY: b.y, chatW: b.width, chatH: b.height });
  saveConfig();
}
ipcMain.on('chat-reset-position', resetChatPosition);

// everything back to the first-run layout: pet size + position, chat size + position
function resetAll() {
  config.petScale = 0.75;
  const { w, h } = petSize();
  const { x, y } = defaultPosition();
  win.setResizable(true);
  win.setBounds({ x, y, width: w, height: h });
  win.setResizable(false);
  win.webContents.setZoomFactor(config.petScale);
  config.x = x; config.y = y;
  config.chatW = 380; config.chatH = 560;
  saveConfig();
  showPet();
  if (chatWin && !chatWin.isDestroyed()) resetChatPosition();
  refreshMenus();
}
ipcMain.on('reset-all', resetAll);
ipcMain.on('chat-toggle', () => { if (chatWin && chatWin.isVisible()) closeChat(); else openChat(); });

// chat -> pet: let the pet react to questions asked in the chat window
ipcMain.on('pet-state', (_e, state, message) => {
  if (win && !win.isDestroyed()) win.webContents.send('state', { state, message: message || '', ts: Date.now(), local: true });
});

app.on('before-quit', () => { app.isQuitting = true; });

// ======================================================================
// Pet size (mouse wheel on the pet, or menu)
// ======================================================================
function setPetScale(sc) {
  if (!win || win.isDestroyed()) return;
  const old = win.getBounds();
  config.petScale = Math.round(Math.min(SCALE_MAX, Math.max(SCALE_MIN, sc)) * 100) / 100;
  const { w, h } = petSize();
  // keep the pet's feet in place (bottom center)
  const x = Math.round(old.x + (old.width - w) / 2);
  const y = old.y + old.height - h;
  win.setResizable(true);
  win.setBounds({ x, y, width: w, height: h });
  win.setResizable(false);
  win.webContents.setZoomFactor(config.petScale);
  config.x = x; config.y = y;
  saveConfig();
  refreshMenus();
}
ipcMain.on('pet-scale-step', (_e, dir) => setPetScale((config.petScale || 0.75) + (dir > 0 ? 0.05 : -0.05)));

function sendSettings() {
  if (win && !win.isDestroyed()) {
    win.webContents.send('settings', {
      fun: config.fun !== false, chatter: config.chatter !== false,
      reactions: config.reactions !== false, season: config.season !== false,
    });
  }
}

// ======================================================================
// Notifications (+ system sound) when a task finishes or Claude needs you.
// "Finished" is only announced when you probably looked away:
// the task took 30s+ or you haven't touched the mouse/keyboard for 30s.
// ======================================================================
const taskStart = new Map(); // session -> when the request started
function maybeNotify(s) {
  const key = s.session || 'default';
  if (s.event === 'UserPromptSubmit') { taskStart.set(key, s.ts); return; }
  if (config.notify === false || !Notification.isSupported()) return;

  let title = null;
  let body = s.message || '';
  if (s.event === 'Stop') {
    const took = s.ts - (taskStart.get(key) || s.ts);
    taskStart.delete(key);
    let idle = 0;
    try { idle = powerMonitor.getSystemIdleTime(); } catch (_) {}
    if (took < 30000 && idle < 30) return;
    const min = Math.round(took / 60000);
    title = `✓ 작업 끝${s.project ? ` · ${s.project}` : ''}`;
    body = min >= 1 ? `${min}분 걸렸어. 결과 확인해봐` : '결과 확인해봐';
  } else if (s.state === 'waiting') {
    title = `? 확인 필요${s.project ? ` · ${s.project}` : ''}`;
  } else {
    return;
  }
  const n = new Notification({ title, body, silent: false, icon: path.join(__dirname, 'icon.png') });
  n.on('click', () => showPet());
  n.show();
}
