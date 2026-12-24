// App entry: single instance, PATH fix, pet + chat windows, tray, shortcut, 250ms polling of state.json / command.json.
import { mkdirSync, rmSync } from 'node:fs';
import { cleanName } from '@shared/config';
import { readJson, writeJsonAtomic } from '@shared/files';
import { clearNext } from '@shared/next';
import { paths, petHome } from '@shared/paths';
import { answerRequest, listRequests } from '@shared/requests';
import { takeStates } from '@shared/states';
import { type ChatOpen, type IncomingState, IPC, type PetState } from '@shared/types';
import { app, globalShortcut, Menu } from 'electron';
import { cancelAsk, fixPath, openGeneral } from './ask';
import { openChat, resetChat, sendToChat, setChatAlwaysOnTop, startAutoFollow } from './chatWindow';
import { commandPoller } from './commands';
import { characterInfo, config, save } from './config';
import { autoStart, claudeConnected, setAutoStart, setClaudeConnected } from './hooks';
import { registerIpc } from './ipc';
import { buildMenuTemplate, lastSignalLabel, type MenuActions } from './menu';
import { nextInfo, noteSignal, settle } from './next';
import { notifyState } from './notify';
import { offerCommit } from './offer';
import {
  createPetWindow,
  hidePet,
  isPetVisible,
  openPetDevTools,
  petWindow,
  resetPet,
  sendCharacter,
  sendSettings,
  sendState,
  setPetAlwaysOnTop,
  setPetScale,
  setRequests,
  showPet,
  togglePet,
} from './petWindow';
import { sessionIds } from './transcript';
import { createTray, registerShortcut } from './tray';
import { stopAllWork } from './work';

if (!app.requestSingleInstanceLock()) app.exit(); // quit() would still run whenReady below
// Windows needs an app id to show notifications: the installer's appId (electron-builder.yml), or the binary in dev.
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'com.bigstarpet.app' : process.execPath);
app.on('second-instance', () => showPet()); // launched again → just show the pet

let lastState: PetState | null = null;

const readState = (): PetState | null => {
  const s = readJson(paths.state()) as PetState | null;
  return s && typeof s === 'object' && typeof s.ts === 'number' ? s : null;
};

/** SPEC 7: pet size + position and chat size + position back to defaults; character and options stay. */
const resetAll = (): void => {
  resetPet();
  resetChat();
};

const showChat = (open?: ChatOpen): void => {
  showPet();
  void openChat(open);
};

const characterChanged = (): void => {
  save();
  sendCharacter();
  sendToChat(IPC.character, characterInfo());
};

const actions: MenuActions = {
  openChat: (panel) => showChat({ panel }),
  openGeneral: () => void openGeneral(''),
  setCharacter: (id) => {
    config.character = id;
    characterChanged();
  },
  setScale: setPetScale,
  setOption: (key, on) => {
    config[key] = on;
    save();
    if (key === 'alwaysOnTop') {
      setPetAlwaysOnTop(on);
      setChatAlwaysOnTop(on);
    } else sendSettings();
  },
  openDevTools: openPetDevTools,
  toggle: togglePet,
  resetAll,
  quit: () => app.quit(),
  setClaudeConnected,
  setAutoStart,
};

const buildMenu = (): Menu =>
  Menu.buildFromTemplate(
    buildMenuTemplate(
      config,
      {
        lastSignal: lastSignalLabel(lastState, Date.now()),
        visible: isPetVisible(),
        connected: claudeConnected(),
        autoStart: autoStart(),
      },
      actions,
    ),
  );

const removePid = (): void => {
  if (readJson(paths.appPid()) === process.pid) rmSync(paths.appPid(), { force: true });
};

function startPolling(): void {
  const pollCommand = commandPoller({ show: showPet, hide: hidePet, toggle: togglePet, reset: resetAll });
  takeStates(); // left over from a crash: too old to react to
  clearNext(); // instructions for work that is long over
  let seenIds: string[] = [];
  setInterval(() => {
    pollCommand();
    const requests = listRequests(Date.now());
    const ids = requests.map((r) => r.id);
    if (ids.join() !== seenIds.join()) {
      setRequests(requests);
      if (!isPetVisible() && config.popOnAlert && ids.some((id) => !seenIds.includes(id))) showPet();
      seenIds = ids;
      sendToChat(IPC.overviewChanged);
    }
    for (const raw of takeStates()) {
      const s = settle(raw);
      if (!s) continue;
      // every turn of the pet's own work ends its session: that must not send the pet to sleep
      if (s.event === 'SessionEnd' && sessionIds(paths.workSessions()).has(s.session)) continue;
      lastState = s;
      sendState(s as IncomingState);
      noteSignal(s);
      offerCommit(s).catch((e: unknown) => console.log(`[offer] ${e}`));
      sendToChat(IPC.next, nextInfo(s.session));
      sendToChat(IPC.overviewChanged);
      notifyState(s, config.notify, showPet);
      // pop up when Claude needs you, even if hidden
      if (!isPetVisible() && config.popOnAlert && (s.state === 'waiting' || s.state === 'done')) showPet();
    }
  }, 250);
}

void app.whenReady().then(() => {
  if (process.platform === 'darwin') app.dock?.hide();
  fixPath();
  mkdirSync(petHome(), { recursive: true });
  lastState = readState();
  const win = createPetWindow({
    initialState: () => (lastState?.event === 'SubagentStop' ? null : (lastState as IncomingState | null)),
  });
  win.on('session-end', removePid); // Windows shutdown / logout: no will-quit
  createTray({ onClick: togglePet, buildMenu });
  registerShortcut(togglePet);
  registerIpc({
    showMenu: () => {
      const w = petWindow();
      if (w) buildMenu().popup({ window: w });
    },
    openChat: showChat,
    resetAll,
    setName: (name) => {
      config.petName = cleanName(name);
      characterChanged();
    },
    answerRequest: (id, answer) => {
      const now = Date.now();
      const session = listRequests(now).find((r) => r.id === id)?.session ?? '';
      if (answerRequest(id, answer, now)) {
        noteSignal({ session, state: 'working', message: '이어서 진행 중', ts: now });
        sendState({ state: 'working', message: '이어서 진행 중', ts: now, local: true });
      }
    },
  });
  startPolling();
  writeJsonAtomic(paths.appPid(), process.pid); // hooks wait for buttons from now on
  startAutoFollow();
});

app.on('before-quit', () => {
  cancelAsk();
  stopAllWork(); // nobody would be left to answer it
});
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  removePid();
});
app.on('window-all-closed', () => {
  // keep running in the tray
});
