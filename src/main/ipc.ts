// IPC handlers for the pet and chat renderers.

import { dismissRequest, parseAnswer } from '@shared/requests';
import { type AskOptions, IPC, type PermissionAnswer, type PetStateName } from '@shared/types';
import { clipboard, ipcMain } from 'electron';
import { ask, cancelAsk, openGeneral } from './ask';
import { closeChat, termClose, termOpen } from './chatWindow';
import { scheduleNext } from './next';
import { hidePet, sendState, startDrag, stepPetScale, stopDrag } from './petWindow';

const STATES: PetStateName[] = ['idle', 'thinking', 'working', 'done', 'waiting', 'error', 'sleep'];

export function registerIpc(h: {
  showMenu: () => void;
  openChat: () => void;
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
  ipcMain.on(IPC.chatOpen, h.openChat);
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
  ipcMain.handle(IPC.openGeneral, (_e, q: unknown) => openGeneral(String(q ?? '')));
  ipcMain.on(IPC.copy, (_e, text: unknown) => clipboard.writeText(String(text ?? '')));
}
