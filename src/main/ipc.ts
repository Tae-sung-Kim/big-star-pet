// IPC handlers for the pet and chat renderers.

import { dismissRequest, parseAnswer } from '@shared/requests';
import {
  type AskOptions,
  CHAT_PANELS,
  type ChatOpen,
  type GitResult,
  IPC,
  type PermissionAnswer,
  type PetStateName,
  type WorkResult,
} from '@shared/types';
import { BrowserWindow, clipboard, dialog, ipcMain } from 'electron';
import { ask, cancelAsk, openGeneral } from './ask';
import { fileDiff, listChanges } from './changes';
import { closeChat, sendToChat, termClose, termOpen } from './chatWindow';
import { commit, push, writeMessage } from './commit';
import { nextInfo, noteSignal, scheduleNext } from './next';
import { dropOffer, gitDone } from './offer';
import { overview } from './overview';
import { hidePet, sendState, startDrag, stepPetScale, stopDrag } from './petWindow';
import { cwdOf } from './transcript';
import { sendWork, startWork, stopWork } from './work';

const STATES: PetStateName[] = ['idle', 'thinking', 'working', 'done', 'waiting', 'error', 'sleep'];

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
const NO_FOLDER = '이 대화의 폴더를 몰라요';

/** Pushing shows the commits to others, so it always asks. null = no. */
async function confirmPush(cwd: string, w: BrowserWindow | null): Promise<GitResult | null> {
  const to = (await listChanges(cwd)).push;
  if (!to || !w) return { ok: false, error: '올릴 커밋이 없어요' };
  const { response } = await dialog.showMessageBox(w, {
    type: 'question',
    message: `커밋 ${to.commits}개를 올릴까요?`,
    detail: `저장소: ${to.url}\n브랜치: ${to.branch}\n\n올리면 이 저장소를 보는 사람들이 볼 수 있어요.`,
    buttons: ['올리기', '취소'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  return response === 0 ? push(cwd, to) : null;
}

const celebrate = (r: GitResult | null, message: string, reaction: 'confetti' | 'rocket'): void => {
  if (r?.ok) sendState({ state: 'done', message, reaction, ts: Date.now(), local: true });
};

const workEnded = (id: string, r: WorkResult): void => {
  sendToChat(IPC.workEnd, { id, error: r.ok ? undefined : r.error });
  if (r.ok) return; // the Stop hook already said so
  noteSignal({ session: id, state: 'idle', message: '작업이 멈췄어요', ts: Date.now() });
  sendToChat(IPC.next, nextInfo(id));
  sendState({ state: 'error', message: '작업이 멈췄어요', ts: Date.now(), local: true });
};

export function registerIpc(h: {
  showMenu: () => void;
  openChat: (open: ChatOpen) => void;
  resetAll: () => void;
  setName: (name: string) => void;
  answerRequest: (id: string, answer: PermissionAnswer) => void;
}): void {
  // pet window
  ipcMain.on(IPC.dragStart, startDrag);
  ipcMain.on(IPC.dragEnd, stopDrag);
  ipcMain.on(IPC.petScaleStep, (_e, dir: unknown) => stepPetScale(dir === 1 ? 1 : -1));
  ipcMain.on(IPC.menu, h.showMenu);
  ipcMain.on(IPC.hide, hidePet);
  ipcMain.on(IPC.chatOpen, (_e, panel: unknown, id: unknown) =>
    h.openChat({ panel: CHAT_PANELS.find((p) => p === panel), id: typeof id === 'string' ? id : undefined }),
  );
  ipcMain.on(IPC.dismissOffer, (_e, session: unknown) => dropOffer(String(session ?? '')));
  ipcMain.on(IPC.answerRequest, (_e, id: unknown, raw: unknown) => {
    const answer = parseAnswer(raw);
    if (typeof id === 'string' && answer) h.answerRequest(id, answer);
  });
  ipcMain.on(IPC.dismissRequest, (_e, id: unknown) => {
    // no answer was given, so only stop showing "needs permission"; the next signal says what really happens
    if (dismissRequest(String(id ?? ''), Date.now())) {
      sendState({ state: 'idle', message: '', ts: Date.now(), local: true });
    }
  });

  // chat window
  ipcMain.on(IPC.chatClose, closeChat);
  ipcMain.on(IPC.resetAll, h.resetAll);
  ipcMain.on(IPC.setName, (_e, name: unknown) => h.setName(String(name ?? '')));
  // chat → pet: react while a question is being answered (not recorded as a terminal session)
  ipcMain.on(IPC.petState, (_e, state: unknown) => {
    if (STATES.includes(state as PetStateName)) {
      sendState({ state: state as PetStateName, message: '', ts: Date.now(), local: true });
    }
  });
  ipcMain.handle(IPC.ask, (_e, q: unknown, opts: unknown) => {
    const o = (opts && typeof opts === 'object' ? opts : {}) as AskOptions;
    return ask(String(q ?? ''), typeof o.forkFrom === 'string' ? o.forkFrom : null);
  });
  ipcMain.on(IPC.askCancel, cancelAsk);
  ipcMain.handle(IPC.termOpen, (_e, id: unknown) => termOpen(typeof id === 'string' ? id : 'auto'));
  ipcMain.on(IPC.termClose, termClose);
  ipcMain.handle(IPC.nextSet, (_e, id: unknown, text: unknown) => scheduleNext(String(id ?? ''), String(text ?? '')));
  ipcMain.handle(IPC.pickFolder, async (e) => {
    const w = BrowserWindow.fromWebContents(e.sender);
    if (!w) return null;
    const r = await dialog.showOpenDialog(w, { properties: ['openDirectory', 'createDirectory'] });
    return r.filePaths[0] ?? null;
  });
  ipcMain.handle(IPC.workStart, (_e, cwd: unknown, text: unknown) =>
    startWork(String(cwd ?? ''), String(text ?? ''), workEnded),
  );
  ipcMain.handle(IPC.workSend, (_e, id: unknown, text: unknown) =>
    sendWork(String(id ?? ''), String(text ?? ''), workEnded),
  );
  ipcMain.on(IPC.workStop, (_e, id: unknown) => stopWork(String(id ?? '')));
  ipcMain.handle(IPC.changes, (_e, id: unknown) => {
    const cwd = cwdOf(id);
    return cwd ? listChanges(cwd) : { files: [], more: 0, error: NO_FOLDER };
  });
  ipcMain.handle(IPC.fileDiff, (_e, id: unknown, path: unknown) => {
    const cwd = cwdOf(id);
    return cwd ? fileDiff(cwd, String(path ?? '')) : '';
  });
  ipcMain.handle(IPC.commitMessage, (_e, id: unknown, paths: unknown) => {
    const cwd = cwdOf(id);
    return cwd ? writeMessage(cwd, strings(paths)) : { ok: false, error: NO_FOLDER };
  });
  ipcMain.handle(IPC.commit, async (_e, id: unknown, paths: unknown, message: unknown): Promise<GitResult> => {
    const cwd = cwdOf(id);
    const r: GitResult = cwd
      ? await commit(cwd, strings(paths), String(message ?? ''))
      : { ok: false, error: NO_FOLDER };
    celebrate(r, '커밋 완료! 축하해요 🎉', 'confetti');
    if (r.ok) await gitDone(cwd);
    return r;
  });
  ipcMain.handle(IPC.push, async (e, id: unknown): Promise<GitResult | null> => {
    const cwd = cwdOf(id);
    if (!cwd) return { ok: false, error: NO_FOLDER };
    const r = await confirmPush(cwd, BrowserWindow.fromWebContents(e.sender));
    celebrate(r, '푸시 완료! 슝~', 'rocket');
    if (r?.ok) await gitDone(cwd);
    return r;
  });
  ipcMain.handle(IPC.overview, () => overview());
  ipcMain.handle(IPC.openGeneral, (_e, q: unknown) => openGeneral(String(q ?? '')));
  ipcMain.on(IPC.copy, (_e, text: unknown) => clipboard.writeText(String(text ?? '')));
}
