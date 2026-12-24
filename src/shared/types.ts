export type PetStateName = 'idle' | 'thinking' | 'working' | 'done' | 'waiting' | 'error' | 'sleep';
export type Reaction = '' | 'confetti' | 'cheer' | 'rocket' | 'despair' | 'scream' | 'faint';

/** ~/.big-star-pet/state.json — written by the hook. */
export interface PetState {
  state: PetStateName;
  message: string;
  event: string;
  tool: string;
  project: string;
  session: string;
  reaction: Reaction;
  ts: number;
}

export interface SessionInfo {
  transcript: string;
  project: string;
  cwd: string;
  ts: number;
  ended: boolean;
}

/** ~/.big-star-pet/sessions.json */
export type Sessions = Record<string, SessionInfo>;

export const CHARACTER_IDS = ['tofu', 'potato', 'mug', 'booger', 'poop', 'sock'] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];
export const CHARACTER_NAMES: Record<CharacterId, string> = {
  tofu: '두부',
  potato: '감자',
  mug: '라떼',
  booger: '코딱이',
  poop: '뿌직이',
  sock: '킁킁이',
};

export const PET_NAME_MAX = 12;
/** `name` is the user's own name for the pet, or the character's. */
export interface CharacterInfo {
  id: CharacterId;
  name: string;
}

/** State sent to the pet renderer: from state.json, or `local` from the chat window. */
export interface IncomingState extends Partial<PetState> {
  state: PetStateName;
  message: string;
  ts: number;
  local?: boolean;
  initial?: boolean;
}

/** How long a permission request waits for the pet's button. */
export const WAIT_MS = 60_000;
export type PermissionBehavior = 'allow' | 'deny';

/** ~/.big-star-pet/requests/<id>.json — a permission prompt waiting for an answer. */
export interface PermissionCard {
  id: string;
  /** the waiting hook process */
  pid: number;
  session: string;
  project: string;
  tool: string;
  detail: string;
  ts: number;
}

export interface PetSettings {
  fun: boolean;
  chatter: boolean;
  reactions: boolean;
  season: boolean;
}

/** IPC channel names (ARCHITECTURE.md). Channels are added as each phase needs them. */
export const IPC = {
  state: 'state',
  character: 'character',
  setName: 'set-name',
  settings: 'settings',
  requests: 'requests',
  answerRequest: 'answer-request',
  dragStart: 'drag-start',
  dragEnd: 'drag-end',
  petScaleStep: 'pet-scale-step',
  menu: 'menu',
  hide: 'hide',
  chatOpen: 'chat-open',
  chatClose: 'chat-close',
  openChat: 'open-chat',
  closeChat: 'close-chat',
  termAppend: 'term-append',
  termReload: 'term-reload',
  termSessions: 'term-sessions',
  termOpen: 'term-open',
  termClose: 'term-close',
  resetAll: 'reset-all',
  petState: 'pet-state',
  ask: 'ask',
  askCancel: 'ask-cancel',
  openGeneral: 'open-general',
  copy: 'copy',
} as const;

/** One line in the chat Code tab, parsed from a Claude Code transcript (SPEC 5-4). */
export interface TranscriptItem {
  role: 'user' | 'assistant' | 'tool';
  text: string;
  error?: boolean;
  ts: number | null;
}

/** A Claude Code conversation the Code tab can show. */
export interface TermSession {
  id: string;
  transcript: string;
  project: string;
  cwd: string;
  ts: number;
  ended?: boolean;
}

export interface TermOpenResult {
  sessions: TermSession[];
  session: TermSession | null;
  items: TranscriptItem[];
  truncated?: boolean;
  error?: string;
}

export interface AskOptions {
  /** terminal session to fork from (null = no conversation selected). */
  forkFrom?: string | null;
}
export interface AskResult {
  ok: boolean;
  text?: string;
  cost?: number;
  error?: string;
}
export type OpenGeneralResult = { ok: true; where: string } | { ok: false; error: string };

/** The only global preload exposes to renderers: `window.petApi` (pet and chat windows). */
export interface PetApi {
  // pet window
  onState(cb: (s: IncomingState) => void): void;
  onCharacter(cb: (c: CharacterInfo) => void): void;
  onSettings(cb: (s: PetSettings) => void): void;
  onRequests(cb: (r: PermissionCard[]) => void): void;
  answerRequest(id: string, behavior: PermissionBehavior): void;
  dragStart(): void;
  dragEnd(): void;
  petScaleStep(dir: 1 | -1): void;
  showMenu(): void;
  hide(): void;
  openChat(): void;
  // chat window
  /** `rename`: also open the name box */
  onOpenChat(cb: (rename: boolean) => void): void;
  setName(name: string): void;
  onCloseChat(cb: () => void): void;
  onTermAppend(cb: (d: { id: string; items: TranscriptItem[] }) => void): void;
  onTermReload(cb: () => void): void;
  closeChat(): void;
  resetAll(): void;
  petState(state: PetStateName): void;
  ask(question: string, opts: AskOptions): Promise<AskResult>;
  cancelAsk(): void;
  termSessions(): Promise<TermSession[]>;
  termOpen(id: string): Promise<TermOpenResult>;
  termClose(): void;
  openGeneral(question: string): Promise<OpenGeneralResult>;
  copy(text: string): void;
}

/** ~/.big-star-pet/config.json */
export interface Config {
  x: number | null;
  y: number | null;
  petScale: number;
  character: CharacterId;
  /** empty = the character's own name */
  petName: string;
  alwaysOnTop: boolean;
  popOnAlert: boolean;
  hidden: boolean;
  fun: boolean;
  chatter: boolean;
  notify: boolean;
  reactions: boolean;
  season: boolean;
  chatX: number | null;
  chatY: number | null;
  chatW: number;
  chatH: number;
}
