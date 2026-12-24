// Chat window: watch the terminal Claude Code conversation + ask in its context.
import {
  CHARACTER_IDS,
  CHARACTER_NAMES,
  type ChangedFile,
  type NextInfo,
  type SessionStatus,
  type TermSession,
  type TranscriptItem,
} from '@shared/types';
import { josa } from '../josa';
import { diffLines } from './diff';
import { renderMarkdown } from './markdown';

const api = window.petApi;
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const termLog = $('term-log');
const termName = $('term-name');
const form = $<HTMLFormElement>('chat-form');
const input = $<HTMLTextAreaElement>('chat-input');
const send = $<HTMLButtonElement>('chat-send');

let petName = CHARACTER_NAMES.tofu;
let asking = false;
let termId: string | null = null;
/** 'auto' = whatever conversation is the latest */
let selected = 'auto';
/** the shown conversation was started from the pet: the box below continues it */
let isWork = false;
let working = false;

const MAX_TERM_ITEMS = 400;
const HINT = {
  noTerm:
    '터미널 대화가 아직 없어요. 터미널에서 claude 로 질문 하나 보내면 여기에 같이 떠요. 지금 질문하시면 제가 따로 대답해 드릴게요.',
  truncated: '(앞부분은 생략하고 최근 대화만 보여 드려요)',
};

// ---------- messages ----------
function addMsg(kind: string, text: string, opts: { md?: boolean; cost?: number } = {}): HTMLElement {
  const el = document.createElement('div');
  el.className = `msg ${kind}`;
  el.dataset.pet = ''; // not from the terminal: kept when the conversation reloads
  if (opts.md)
    el.innerHTML = renderMarkdown(text); // renderMarkdown escapes everything first
  else el.textContent = text;
  if (typeof opts.cost === 'number') {
    const c = document.createElement('span');
    c.className = 'cost';
    c.textContent = `$${opts.cost.toFixed(3)}`;
    el.appendChild(c);
  }
  termLog.appendChild(el);
  termLog.scrollTop = termLog.scrollHeight;
  return el;
}

// ---------- character theme ----------
api.onCharacter((c) => {
  const id = CHARACTER_IDS.includes(c.id) ? c.id : 'tofu';
  for (const k of CHARACTER_IDS) document.body.classList.remove(`char-${k}`);
  document.body.classList.add(`char-${id}`);
  petName = c.name;
});

// ---------- terminal conversation ----------
function ago(ts: number): string {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.round(s / 60)}분 전`;
  if (s < 86400) return `${Math.round(s / 3600)}시간 전`;
  return `${Math.round(s / 86400)}일 전`;
}

function termItem(it: TranscriptItem): HTMLElement {
  const el = document.createElement('div');
  if (it.role === 'tool') {
    el.className = `tline${it.error ? ' err' : ''}`;
    el.textContent = it.error ? it.text : `· ${it.text}`;
  } else {
    el.className = `msg ${it.role === 'user' ? 'me' : 'bot'}`;
    if (it.role === 'assistant') el.innerHTML = renderMarkdown(it.text);
    else el.textContent = it.text;
  }
  return el;
}

/** Auto-scroll only when the user is already near the bottom. */
function appendTerm(items: TranscriptItem[]): void {
  const nearBottom = termLog.scrollHeight - termLog.scrollTop - termLog.clientHeight < 60;
  for (const it of items) termLog.appendChild(termItem(it));
  while (termLog.children.length > MAX_TERM_ITEMS) termLog.firstChild?.remove();
  if (nearBottom) termLog.scrollTop = termLog.scrollHeight;
}

function termHint(text: string): void {
  const h = document.createElement('div');
  h.className = 'msg hint';
  h.textContent = text;
  termLog.appendChild(h);
}

async function loadTerm(sel: string): Promise<void> {
  const r = await api.termOpen(sel);
  selected = sel === 'auto' || !r.session ? 'auto' : r.session.id;
  const name = r.session ? `${r.session.project || '?'}${r.session.work ? ' (펫 작업)' : ''}` : '';
  termName.textContent = [selected === 'auto' ? '자동' : '', name].filter(Boolean).join(' · ');
  const id = r.session?.id ?? null;
  const keep = id === termId || asking ? [...termLog.querySelectorAll('[data-pet]')] : [];
  termId = id;
  termLog.replaceChildren();
  isWork = !!r.session?.work;
  working = !!r.running;
  refreshSend();
  fillFolders(r.sessions);
  void refreshChanges();
  showNext(r.next);
  if (!r.session) termHint(HINT.noTerm);
  if (r.truncated) termHint(HINT.truncated);
  if (r.error) appendTerm([{ role: 'tool', text: r.error, error: true, ts: null }]);
  appendTerm(r.items);
  termLog.append(...keep);
  termLog.scrollTop = termLog.scrollHeight;
}

api.onTermAppend(({ id, items }) => {
  if (id === termId) appendTerm(items);
});
api.onTermReload(() => {
  // a half-written text belongs to the conversation on screen: don't switch under it
  if (asking || gitBusy || input.value.trim() || commitMsg.value.trim()) return;
  void loadTerm(selected);
});

// ---------- next instruction for the terminal (SPEC 5-8) ----------
const nextBtn = $<HTMLButtonElement>('chat-next');
function showNext(n: NextInfo | undefined): void {
  nextBtn.disabled = !n?.busy;
  $('next-bar').hidden = !n?.text;
  const when = n?.busy ? '작업이 끝나면 이어서' : '작업이 이미 끝났어요. 다음 작업이 끝나면 전달돼요';
  $('next-text').textContent = `${when}: ${n?.text ?? ''}`;
}
async function setNext(text: string): Promise<void> {
  if (termId) showNext(await api.setNext(termId, text));
}
api.onNext((n) => {
  if (n.id === termId) showNext(n);
});
nextBtn.addEventListener('click', () => {
  const text = input.value.trim();
  if (!text) return input.focus();
  input.value = '';
  void setNext(text);
});
$('next-cancel').addEventListener('click', () => void setNext(''));

// ---------- top bar buttons ----------
$('chat-close').addEventListener('click', () => api.closeChat());
$('chat-home').addEventListener('click', () => api.resetAll());

// ---------- 브라우저로: first question box for a new claude.ai chat ----------
const webForm = $<HTMLFormElement>('web-form');
const webInput = $<HTMLTextAreaElement>('web-input');
function showWeb(on: boolean): void {
  webForm.hidden = !on;
  if (on) workForm.hidden = true;
  (on ? webInput : input).focus();
}
$('open-app').addEventListener('click', () => showWeb(webForm.hidden === true));
webInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    webForm.requestSubmit();
  } else if (e.key === 'Escape') {
    e.stopPropagation(); // close only this box, not the window
    showWeb(false);
  }
});
webForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = webInput.value.trim();
  const r = await api.openGeneral(q);
  if (!r.ok) {
    addMsg('err', r.error || '열기 실패');
    return;
  }
  webInput.value = '';
  showWeb(false);
  addMsg(
    'hint',
    q
      ? `${r.where}에서 질문을 채워서 열었어요. 안 채워져 있으면 Ctrl+V를 눌러 주세요.`
      : `${r.where}에서 새 채팅을 열었어요.`,
  );
});

// ---------- new work: pick a folder, tell Claude what to do (SPEC 5-9) ----------
const workForm = $<HTMLFormElement>('work-form');
const workCwd = $<HTMLSelectElement>('work-cwd');
const workInput = $<HTMLTextAreaElement>('work-input');
const workStart = $<HTMLButtonElement>('work-start');

function workFailed(error: string): void {
  working = false;
  refreshSend();
  addMsg('err', error);
}
/** Folders of recent conversations, newest first. A picked one stays selected. */
function fillFolders(sessions: TermSession[]): void {
  const picked = workCwd.value;
  const all = new Set([picked, ...sessions.map((s) => s.cwd)].filter(Boolean));
  workCwd.replaceChildren(...[...all].map((c) => new Option(c, c)));
}
function showWork(on: boolean): void {
  workForm.hidden = !on;
  if (on) webForm.hidden = true;
  (on ? workInput : input).focus();
}
$('work-open').addEventListener('click', () => showWork(workForm.hidden === true));
$('work-pick').addEventListener('click', async () => {
  const dir = await api.pickFolder();
  if (!dir) return;
  if (![...workCwd.options].some((o) => o.value === dir)) workCwd.add(new Option(dir, dir), 0);
  workCwd.value = dir;
  workInput.focus();
});
workInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    workForm.requestSubmit();
  } else if (e.key === 'Escape') {
    e.stopPropagation(); // close only this box, not the window
    showWork(false);
  }
});
workForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = workInput.value.trim();
  if (workStart.disabled || !text) return;
  if (!workCwd.value) return $('work-pick').click();
  workStart.disabled = true;
  workStart.textContent = '시작 중';
  const r = await api.startWork(workCwd.value, text);
  workStart.disabled = false;
  workStart.textContent = '시작';
  if (!r.ok) return void addMsg('err', r.error);
  workInput.value = '';
  showWork(false);
  showPanel('log');
  await loadTerm(r.id ?? 'auto');
});
api.onWorkEnd(({ id, error }) => {
  void refreshList();
  if (id !== termId) return;
  working = false;
  refreshSend();
  void refreshChanges();
  if (error) addMsg('err', error);
});

// ---------- changed files in the conversation's folder (SPEC 5-10) ----------
const changesBtn = $<HTMLButtonElement>('changes-open');
const changesBox = $('changes');
const KIND = { new: '새 파일', changed: '수정', deleted: '삭제' };

let files: ChangedFile[] = [];
let seenPaths = new Set<string>();
const skipped = new Set<string>();
let changesOf: string | null = null;

function changedFile(id: string, f: ChangedFile): HTMLElement {
  const box = document.createElement('details');
  const head = document.createElement('summary');
  const pick = document.createElement('input');
  pick.type = 'checkbox';
  pick.checked = !skipped.has(f.path);
  pick.setAttribute('aria-label', `${f.path} 커밋에 넣기`);
  pick.addEventListener('change', () => {
    if (pick.checked) skipped.delete(f.path);
    else skipped.add(f.path);
    refreshCommit();
  });
  head.append(pick, `${KIND[f.kind]} · ${f.path} `);
  for (const [n, sign, cls] of [
    [f.added, '+', 'plus'],
    [f.deleted, '-', 'minus'],
  ] as const) {
    if (!n) continue;
    const count = document.createElement('span');
    count.className = cls;
    count.textContent = `${sign}${n} `;
    head.append(count);
  }
  const body = document.createElement('pre');
  box.append(head, body);
  box.addEventListener('toggle', async () => {
    if (!box.open || body.childElementCount) return;
    const lines = diffLines(await api.fileDiff(id, f.path));
    const shown = lines.length ? lines : [{ kind: 'hunk', text: '보여 드릴 내용이 없어요' }];
    body.replaceChildren(
      ...shown.map((l) => {
        const row = document.createElement('span');
        row.className = l.kind;
        row.textContent = l.text;
        return row;
      }),
    );
  });
  return box;
}

type Panel = 'log' | 'changes' | 'list';
const listBtn = $<HTMLButtonElement>('list-open');
const listBox = $('session-list');
function showPanel(p: Panel): void {
  changesBox.hidden = p !== 'changes';
  listBox.hidden = p !== 'list';
  termLog.hidden = p !== 'log';
  changesBtn.setAttribute('aria-expanded', String(p === 'changes'));
  listBtn.setAttribute('aria-expanded', String(p === 'list'));
  if (p === 'log') termLog.scrollTop = termLog.scrollHeight;
}
const togglePanel = (p: Panel, box: HTMLElement): void => showPanel(box.hidden ? p : 'log');

const commitForm = $<HTMLFormElement>('commit-form');
const commitMsg = $<HTMLTextAreaElement>('commit-msg');
const commitGo = $<HTMLButtonElement>('commit-go');
const pushGo = $<HTMLButtonElement>('push-go');
const gitNote = $('git-note');
let gitBusy = '';

const pickedPaths = (): string[] => files.map((f) => f.path).filter((p) => !skipped.has(p));
function refreshCommit(): void {
  const n = pickedPaths().length;
  commitGo.disabled = !!gitBusy || !n;
  pushGo.disabled = !!gitBusy;
  commitGo.textContent = gitBusy || (commitMsg.value.trim() ? `${n}개 커밋` : '메시지 쓰기');
}

async function refreshChanges(): Promise<void> {
  const id = termId;
  changesBtn.disabled = !id;
  if (!id) return showPanel(listBox.hidden ? 'log' : 'list');
  const c = await api.changes(id);
  if (id !== termId) return; // another conversation was opened meanwhile
  if (id !== changesOf) {
    changesOf = id;
    seenPaths = new Set();
    skipped.clear();
    commitMsg.value = '';
    gitNote.textContent = '';
  }
  files = c.files;
  for (const f of files) if (!seenPaths.has(f.path) && f.secret) skipped.add(f.path);
  seenPaths = new Set(files.map((f) => f.path));
  const n = files.length + c.more;
  changesBtn.textContent = n ? `변경·커밋 ${n}` : '변경·커밋';
  const note = document.createElement('div');
  note.className = 'note';
  note.textContent = c.error ?? (n ? '마지막 커밋 뒤에 바뀐 파일이에요. 체크한 것만 커밋해요.' : '바뀐 파일이 없어요');
  if (c.more) note.textContent += ` (외 ${c.more}개는 생략)`;
  $('changes-list').replaceChildren(note, ...files.map((f) => changedFile(id, f)));
  commitForm.hidden = !files.length;
  pushGo.hidden = !c.push;
  if (c.push) pushGo.textContent = `커밋 ${c.push.commits}개 올리기 (push) · ${c.push.branch}`;
  refreshCommit();
}
changesBtn.addEventListener('click', () => {
  togglePanel('changes', changesBox);
  if (!changesBox.hidden) void refreshChanges();
});
commitMsg.addEventListener('input', refreshCommit);

/** One git job at a time; `run` returns the note to show. */
async function gitJob(label: string, run: (id: string) => Promise<string>): Promise<void> {
  const id = termId;
  if (!id || gitBusy) return;
  gitBusy = label;
  gitNote.textContent = '';
  refreshCommit();
  const note = await run(id).catch((e: unknown) => String(e));
  gitBusy = '';
  if (id === termId) gitNote.textContent = note;
  refreshCommit();
  await refreshChanges();
}
commitForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const paths = pickedPaths();
  const message = commitMsg.value.trim();
  if (!paths.length) return;
  if (!message) {
    void gitJob('쓰는 중…', async (id) => {
      const r = await api.commitMessage(id, paths);
      if (!r.ok) return r.error;
      if (id === termId && !commitMsg.value.trim()) commitMsg.value = r.message ?? '';
      return '메시지를 확인하고 커밋을 눌러 주세요';
    });
    return;
  }
  void gitJob('커밋 중…', async (id) => {
    const r = await api.commit(id, paths, message);
    if (!r.ok) return r.error;
    if (id === termId) commitMsg.value = '';
    return '커밋했어요';
  });
});
pushGo.addEventListener('click', () => {
  void gitJob('올리는 중…', async (id) => {
    const r = await api.push(id);
    return !r ? '' : r.ok ? '올렸어요' : r.error;
  });
});

// ---------- session list (SPEC 5-11) ----------
const STATUS: Record<SessionStatus, string> = {
  waiting: '답 기다림',
  working: '작업 중',
  quiet: '10분 넘게 조용함',
  done: '끝남',
  rest: '쉬는 중',
  ended: '종료됨',
};
async function refreshList(): Promise<void> {
  const rows = await api.overview();
  const active = rows.filter((r) => r.status === 'waiting' || r.status === 'working').length;
  listBtn.textContent = active ? `작업 목록 ${active}` : '작업 목록';
  if (listBox.hidden) return;
  const focused = (document.activeElement as HTMLElement | null)?.dataset.id;
  const row = (id: string, cls: string, title: string, detail: string): HTMLElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.dataset.id = id;
    if (id === selected) b.setAttribute('aria-current', 'true');
    const more = document.createElement('small');
    more.textContent = detail;
    b.append(title, more);
    b.addEventListener('click', () => {
      showPanel('log');
      void loadTerm(id);
    });
    return b;
  };
  listBox.replaceChildren(
    row('auto', '', '자동 (최근 대화)', '가장 최근에 움직인 대화를 따라가요'),
    ...rows.map((r) =>
      row(
        r.id,
        r.status,
        `${r.project || '?'}${r.work ? ' (펫 작업)' : ''} · ${STATUS[r.status]}`,
        [ago(r.ts), r.message].filter(Boolean).join(' · '),
      ),
    ),
  );
  if (focused) listBox.querySelector<HTMLElement>(`[data-id="${CSS.escape(focused)}"]`)?.focus();
}
listBtn.addEventListener('click', () => {
  togglePanel('list', listBox);
  void refreshList();
});
api.onOverviewChanged(() => void refreshList());
void refreshList();

// ---------- name box (menu: 캐릭터 > 이름 바꾸기) ----------
const nameForm = $<HTMLFormElement>('name-form');
const nameInput = $<HTMLInputElement>('name-input');
nameInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  e.stopPropagation(); // close only this box, not the window
  nameForm.hidden = true;
  input.focus();
});
nameForm.addEventListener('submit', (e) => {
  e.preventDefault();
  api.setName(nameInput.value);
  nameForm.hidden = true;
  input.focus();
});

// code block copy buttons
document.addEventListener('click', (e) => {
  const btn = (e.target as Element | null)?.closest<HTMLButtonElement>('.copy-code');
  if (!btn) return;
  api.copy(btn.parentElement?.querySelector('pre')?.textContent ?? '');
  btn.textContent = '복사됨!';
  setTimeout(() => {
    btn.textContent = '복사';
  }, 1500);
});

// ---------- asking ----------
function refreshSend(): void {
  send.textContent = asking ? '취소' : working ? '멈추기' : '보내기';
  send.classList.toggle('cancel', asking || working);
  input.placeholder = isWork
    ? '이 작업에 이어서 시킬 일 (Shift+Enter 줄바꿈)'
    : '터미널 대화 보고 물어보기 (Shift+Enter 줄바꿈)';
}
function setAsking(on: boolean): void {
  asking = on;
  refreshSend();
}

input.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (asking) {
    api.cancelAsk();
    return;
  }
  const q = input.value.trim();
  if (working && termId) {
    // the button stops; Enter leaves the text for when this work is done
    if (e.submitter === send) api.stopWork(termId);
    else if (q) {
      input.value = '';
      void setNext(q);
    }
    return;
  }
  if (!q) return;
  input.value = '';
  showPanel('log');
  if (isWork && termId) {
    working = true;
    refreshSend();
    const r = await api.sendWork(termId, q);
    if (!r.ok) workFailed(r.error);
    return;
  }
  const fork = termId;
  addMsg('me mine', q);
  const waiting = addMsg('hint', fork ? '터미널 대화 내용 보고 생각 중...' : `${josa(petName, '이', '가')} 생각 중...`);
  setAsking(true);
  api.petState('thinking');

  const r = await api.ask(q, { forkFrom: fork });

  setAsking(false);
  waiting.remove();
  if (r.ok) {
    addMsg('bot', r.text || '(빈 답변)', { md: true, cost: r.cost });
    api.petState('done');
  } else {
    addMsg('err', r.error || '실패했어요');
    api.petState('error');
  }
  input.focus();
});

// ---------- open / close ----------
api.onOpenChat(({ panel, id }) => {
  if (panel === 'changes' || panel === 'list') showPanel(panel);
  void loadTerm(id ?? selected);
  void refreshList();
  nameForm.hidden = panel !== 'name';
  if (panel === 'name') nameInput.value = petName;
  if (panel === 'work') showWork(true);
  setTimeout(() => (panel === 'name' ? nameInput : panel === 'work' ? workInput : input).focus(), 50);
});
api.onCloseChat(() => api.termClose());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !asking) api.closeChat();
});

void loadTerm('auto');
