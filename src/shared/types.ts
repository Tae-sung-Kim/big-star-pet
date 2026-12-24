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
}

/** How long a permission request waits for the pet's button. The hook timeout in settings.json is a bit longer. */
export const WAIT_MS = 5 * 60_000;

/** The user's answer on the card. */
export type PermissionAnswer =
  /** `always`: also apply the card's `always` rule. `answers`: question text → chosen answer. */
  { behavior: 'allow'; always?: boolean; answers?: Record<string, string> } | { behavior: 'deny'; message?: string };

/** One AskUserQuestion question. */
export interface Question {
  question: string;
  options: { label: string; description: string }[];
  multiSelect: boolean;
}

/** From harmless to "look twice". 'read' is only used when nothing can change. */
export type ExplainLevel = 'read' | 'change' | 'run' | 'net' | 'unknown' | 'secret' | 'danger';
/** The request in plain words. */
export interface Explain {
  title: string;
  level: ExplainLevel;
  steps: string[];
  /** Claude's own description of the command */
  why?: string;
}

/** ~/.big-star-pet/requests/<id>.json — a permission prompt waiting for an answer. */
export interface PermissionCard {
  id: string;
  /** the waiting hook process */
  pid: number;
  session: string;
  project: string;
  tool: string;
  detail: string;
  /** not for questions and plans */
  explain?: Explain;
  /** what "keep allowing" would allow, in this session only */
  always?: string;
  /** from work the pet started: there is no terminal to answer in, so it stays until answered */
  work?: boolean;
  /** AskUserQuestion */
  questions?: Question[];
  ts: number;
}

/** The instruction waiting for a session to finish its current work (SPEC 5-8). */
export interface NextInfo {
  id: string;
  text: string;
  busy: boolean;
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
  dismissRequest: 'dismiss-request',
  offers: 'offers',
  dismissOffer: 'dismiss-offer',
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
  termOpen: 'term-open',
  next: 'next',
  nextSet: 'next-set',
  pickFolder: 'pick-folder',
  workStart: 'work-start',
  workSend: 'work-send',
  workStop: 'work-stop',
  workEnd: 'work-end',
  changes: 'changes',
  fileDiff: 'file-diff',
  commitMessage: 'commit-message',
  commit: 'commit',
  push: 'push',
  overview: 'overview',
  overviewChanged: 'overview-changed',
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
  /** started from the pet: the chat box continues it instead of asking a copy */
  work?: boolean;
}

export type WorkResult = { ok: true; id?: string } | { ok: false; error: string };
export interface ChangedFile {
  path: string;
  kind: 'new' | 'changed' | 'deleted';
  untracked: boolean;
  added: number;
  deleted: number;
  /** its name says it may hold passwords or keys */
  secret?: boolean;
}
/** Commits that could be pushed, and where to. */
export interface PushTarget {
  remote: string;
  /** without any login in it */
  url: string;
  branch: string;
  /** the newest commit counted: only up to here is pushed */
  sha: string;
  commits: number;
}
export type GitResult = { ok: true; message?: string } | { ok: false; error: string };

export type SessionStatus = 'waiting' | 'working' | 'quiet' | 'done' | 'rest' | 'ended';
export interface SessionRow {
  id: string;
  project: string;
  ts: number;
  work: boolean;
  status: SessionStatus;
  message: string;
}
export interface Changes {
  files: ChangedFile[];
  push?: PushTarget;
  /** files left out of the list */
  more: number;
  error?: string;
}
/** Commit card on the pet. No files = only pushing is left. */
export interface CommitOffer {
  id: string;
  session: string;
  project: string;
  files: ChangedFile[];
  /** files left out because they may hold passwords */
  left: number;
  /** files over the list limit */
  more: number;
  push?: PushTarget;
}
export const CHAT_PANELS = ['name', 'work', 'list', 'changes'] as const;
export type ChatPanel = (typeof CHAT_PANELS)[number];
/** What to show when the chat opens; `id`: which conversation. */
export interface ChatOpen {
  panel?: ChatPanel;
  id?: string;
}
export interface WorkEnd {
  id: string;
  error?: string;
}

export interface TermOpenResult {
  sessions: TermSession[];
  session: TermSession | null;
  items: TranscriptItem[];
  truncated?: boolean;
  next?: NextInfo;
  /** the pet's own work is going on in it */
  running?: boolean;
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
  answerRequest(id: string, answer: PermissionAnswer): void;
  /** close the card without answering */
  dismissRequest(id: string): void;
  onOffers(cb: (o: CommitOffer[]) => void): void;
  dismissOffer(session: string): void;
  dragStart(): void;
  dragEnd(): void;
  petScaleStep(dir: 1 | -1): void;
  showMenu(): void;
  hide(): void;
  openChat(panel?: ChatPanel, id?: string): void;
  // chat window
  onOpenChat(cb: (open: ChatOpen) => void): void;
  setName(name: string): void;
  onCloseChat(cb: () => void): void;
  onTermAppend(cb: (d: { id: string; items: TranscriptItem[] }) => void): void;
  onTermReload(cb: () => void): void;
  closeChat(): void;
  resetAll(): void;
  petState(state: PetStateName): void;
  ask(question: string, opts: AskOptions): Promise<AskResult>;
  cancelAsk(): void;
  termOpen(id: string): Promise<TermOpenResult>;
  termClose(): void;
  onNext(cb: (n: NextInfo) => void): void;
  /** '' cancels */
  setNext(id: string, text: string): Promise<NextInfo>;
  pickFolder(): Promise<string | null>;
  startWork(cwd: string, text: string): Promise<WorkResult>;
  sendWork(id: string, text: string): Promise<WorkResult>;
  stopWork(id: string): void;
  onWorkEnd(cb: (w: WorkEnd) => void): void;
  /** uncommitted changes in a conversation's folder */
  changes(id: string): Promise<Changes>;
  fileDiff(id: string, path: string): Promise<string>;
  commitMessage(id: string, paths: string[]): Promise<GitResult>;
  commit(id: string, paths: string[], message: string): Promise<GitResult>;
  /** asks first; null = the user said no */
  push(id: string): Promise<GitResult | null>;
  overview(): Promise<SessionRow[]>;
  onOverviewChanged(cb: () => void): void;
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
