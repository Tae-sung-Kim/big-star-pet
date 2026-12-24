// Exposes `window.petApi` — the only global renderers get. Channel names come from shared/types.

import { IPC, type PetApi } from '@shared/types';
import { contextBridge, ipcRenderer } from 'electron';

const on =
  <T>(ch: string) =>
  (cb: (v: T) => void) => {
    ipcRenderer.on(ch, (_e, v: T) => cb(v));
  };
const send =
  (ch: string) =>
  (...args: unknown[]) =>
    ipcRenderer.send(ch, ...args);

const api: PetApi = {
  // pet window
  onState: on(IPC.state),
  onCharacter: on(IPC.character),
  onSettings: on(IPC.settings),
  onRequests: on(IPC.requests),
  answerRequest: send(IPC.answerRequest),
  dismissRequest: send(IPC.dismissRequest),
  onOffers: on(IPC.offers),
  dismissOffer: send(IPC.dismissOffer),
  dragStart: send(IPC.dragStart),
  dragEnd: send(IPC.dragEnd),
  petScaleStep: send(IPC.petScaleStep),
  showMenu: send(IPC.menu),
  hide: send(IPC.hide),
  openChat: send(IPC.chatOpen),
  // chat window
  onOpenChat: on(IPC.openChat),
  setName: send(IPC.setName),
  onCloseChat: on(IPC.closeChat),
  onTermAppend: on(IPC.termAppend),
  onTermReload: on(IPC.termReload),
  closeChat: send(IPC.chatClose),
  resetAll: send(IPC.resetAll),
  petState: send(IPC.petState),
  ask: (q, opts) => ipcRenderer.invoke(IPC.ask, q, opts),
  cancelAsk: send(IPC.askCancel),
  termOpen: (id) => ipcRenderer.invoke(IPC.termOpen, id),
  termClose: send(IPC.termClose),
  onNext: on(IPC.next),
  setNext: (id, text) => ipcRenderer.invoke(IPC.nextSet, id, text),
  pickFolder: () => ipcRenderer.invoke(IPC.pickFolder),
  startWork: (cwd, text) => ipcRenderer.invoke(IPC.workStart, cwd, text),
  sendWork: (id, text) => ipcRenderer.invoke(IPC.workSend, id, text),
  stopWork: send(IPC.workStop),
  onWorkEnd: on(IPC.workEnd),
  changes: (id) => ipcRenderer.invoke(IPC.changes, id),
  fileDiff: (id, path) => ipcRenderer.invoke(IPC.fileDiff, id, path),
  commitMessage: (id, paths) => ipcRenderer.invoke(IPC.commitMessage, id, paths),
  commit: (id, paths, message) => ipcRenderer.invoke(IPC.commit, id, paths, message),
  push: (id) => ipcRenderer.invoke(IPC.push, id),
  overview: () => ipcRenderer.invoke(IPC.overview),
  onOverviewChanged: on(IPC.overviewChanged),
  openGeneral: (q) => ipcRenderer.invoke(IPC.openGeneral, q),
  copy: send(IPC.copy),
};

contextBridge.exposeInMainWorld('petApi', api);
