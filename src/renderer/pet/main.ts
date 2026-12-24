// Pet renderer: applies Claude Code state, handles click/drag/wheel, reactions, season, chatter.
import {
  CHARACTER_IDS,
  type CharacterId,
  type ExplainLevel,
  type IncomingState,
  type PermissionAnswer,
  type PermissionCard,
  type PetStateName,
  type Question,
  WAIT_MS,
} from '@shared/types';
import { josa } from '../josa';
import './offer';
import { collectAnswers } from './answers';
import { chatterLine, PET_LINES, pick, SLEEP_LINES, WAKE_LINES } from './chatter';
import { isStale, labelFor, STALE_MS, type Tracked, track } from './label';
import { seasonFor } from './season';
import booger from './skins/booger.svg?raw';
import face from './skins/face.svg?raw';
import mug from './skins/mug.svg?raw';
import poop from './skins/poop.svg?raw';
import potato from './skins/potato.svg?raw';
import sock from './skins/sock.svg?raw';
import tofu from './skins/tofu.svg?raw';

const api = window.petApi;
const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;

const stage = $('stage');
const bubble = $('bubble');
const bubbleText = $('bubble-text');
const petEl = $('pet');

// Skins go in first, the shared face on top. Strip each file's outer <svg> wrapper.
const inner = (svg: string): string => svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');
$<SVGGElement>('squash').innerHTML = [tofu, potato, mug, booger, poop, sock, face].map(inner).join('');

const STATES: PetStateName[] = ['idle', 'thinking', 'working', 'done', 'waiting', 'error', 'sleep'];
const DONE_TO_IDLE_MS = 8000;
const ERROR_TO_WORK_MS = 4000;
const IDLE_TO_SLEEP_MS = 5 * 60_000;
const REACT_MS: Record<string, number> = {
  confetti: 2600,
  cheer: 2600,
  rocket: 1800,
  despair: 3200,
  scream: 1800,
  faint: 2700,
};

let current: PetStateName = 'idle';
let character: CharacterId = 'tofu';
let petName = '';
let stateTimer: ReturnType<typeof setTimeout> | undefined;
let lastUpdate = Date.now();
let opts = { fun: true, chatter: true, reactions: true, season: true };

const showBubble = (text: string) => {
  bubbleText.textContent = text;
  bubble.classList.remove('hidden');
};
const hideBubble = () => bubble.classList.add('hidden');
const bubbleHidden = () => bubble.classList.contains('hidden');

// ---------- state + timers (SPEC 4-4, 4-5) ----------
function setState(state: PetStateName, message: string): void {
  current = STATES.includes(state) ? state : 'idle';
  for (const s of STATES) stage.classList.remove(`state-${s}`);
  stage.classList.add(`state-${current}`);
  if (message) showBubble(message);
  else hideBubble();

  clearTimeout(stateTimer);
  if (current === 'done') stateTimer = setTimeout(() => setState('idle', ''), DONE_TO_IDLE_MS);
  else if (current === 'error')
    stateTimer = setTimeout(
      // a failed chat question has nothing to go on with
      () => (shown?.local ? setState('idle', '') : setState('working', '이어서 진행 중')),
      ERROR_TO_WORK_MS,
    );
  else if (current === 'idle') stateTimer = setTimeout(() => setState('sleep', '쿨쿨...'), IDLE_TO_SLEEP_MS);
  else if (current === 'sleep') stateTimer = setTimeout(hideBubble, 4000);
}

// ---------- incoming states (SPEC 4-6) ----------
const sessions = new Map<string, Tracked>();
let shown: IncomingState | null = null;

api.onState((incoming) => {
  if (!incoming?.state) return;
  const now = Date.now();
  lastUpdate = incoming.ts || now;
  if (isStale({ ...incoming, ts: lastUpdate }, now)) {
    setState('idle', '');
    return;
  }
  const s = track(sessions, incoming, now);
  shown = s;
  setState(s.state, labelFor(s, sessions, now));
  if (s.reaction && opts.reactions) playReaction(s.reaction);
});

// keep "n분째" fresh while busy
setInterval(() => {
  if (!shown || !['thinking', 'working'].includes(current) || bubbleHidden()) return;
  bubbleText.textContent = labelFor(shown, sessions, Date.now());
}, 15_000);

// safety net: busy with no signal for 10 minutes → idle
setInterval(() => {
  if (['working', 'thinking', 'waiting'].includes(current) && Date.now() - lastUpdate > STALE_MS) setState('idle', '');
}, 30_000);

// ---------- permission card (SPEC 4-12) ----------
const allowBtn = $<HTMLButtonElement>('card-allow');
const denyBtn = $<HTMLButtonElement>('card-deny');
const closeBtn = $<HTMLButtonElement>('card-close');
const alwaysBtn = $<HTMLButtonElement>('card-always');
const reason = $<HTMLInputElement>('card-reason');
const questionBox = $('card-questions');
const CARD_GUARD_MS = 600;
let card: PermissionCard | undefined;
let cardTimer: ReturnType<typeof setTimeout> | undefined;

let cardLocked = false;

/** The picked answers, or null while a question is open. */
const answers = () =>
  collectAnswers(
    card?.questions ?? [],
    [...questionBox.querySelectorAll('fieldset')].map((f) => ({
      labels: [...f.querySelectorAll<HTMLInputElement>('input:checked')].map((i) => i.value),
      text: f.querySelector<HTMLInputElement>('.other')?.value ?? '',
    })),
  );
const refreshButtons = () => {
  denyBtn.disabled = cardLocked;
  closeBtn.disabled = cardLocked;
  alwaysBtn.disabled = cardLocked;
  allowBtn.disabled = cardLocked || !answers();
};
const lockCard = (locked: boolean) => {
  cardLocked = locked;
  refreshButtons();
};

function questionField(q: Question, n: number): HTMLElement {
  const box = document.createElement('fieldset');
  const title = document.createElement('legend');
  title.textContent = q.question;
  const other = document.createElement('input');
  other.className = 'other';
  other.placeholder = q.multiSelect ? '더 적을 내용 (선택)' : '직접 적기';
  other.setAttribute('aria-label', `${q.question} 직접 적기`);
  const rows = q.options.map((o) => {
    const row = document.createElement('label');
    const pickBox = document.createElement('input');
    pickBox.type = q.multiSelect ? 'checkbox' : 'radio';
    pickBox.name = `q${n}`;
    pickBox.value = o.label;
    const text = document.createElement('span');
    text.textContent = o.label;
    if (o.description) {
      const more = document.createElement('small');
      more.textContent = o.description;
      text.append(more);
    }
    // one choice: an option and typed text replace each other
    if (!q.multiSelect) {
      pickBox.addEventListener('change', () => {
        other.value = '';
      });
      other.addEventListener('input', () => {
        pickBox.checked = false;
      });
    }
    row.append(pickBox, text);
    return row;
  });
  box.append(title, ...rows, other);
  return box;
}
questionBox.addEventListener('input', refreshButtons);
questionBox.addEventListener('change', refreshButtons);

const LEVEL: Record<ExplainLevel, string> = {
  read: '🟢 보기만 해요. 바뀌는 건 없어요.',
  change: '✏️ 내 PC의 파일이 바뀌어요.',
  run: '▶️ 프로그램을 실행해요. 파일이 바뀔 수도 있어요.',
  net: '🌐 인터넷에 연결해요.',
  unknown: '❔ 무엇을 하는지 확실하지 않아요. 원문을 봐 주세요.',
  secret: '🔑 비밀번호가 있을 수 있는 파일이에요. 잘 확인해 주세요.',
  danger: '⚠️ 되돌리기 어려울 수 있어요. 잘 확인해 주세요.',
};
const MAX_RULE = 60;

function fillCard(c: PermissionCard): void {
  const e = c.explain;
  $('card').dataset.level = e?.level ?? '';
  $('card-level').textContent = e ? LEVEL[e.level] : '';
  $('card-steps').replaceChildren(
    ...(e?.steps ?? []).map((text) => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }),
  );
  $('card-why').textContent = e?.why ? `Claude의 설명: ${e.why}` : '';
  $<HTMLDetailsElement>('card-raw').open = !e || ['unknown', 'secret', 'danger'].includes(e.level);
  const plan = c.tool === 'ExitPlanMode';
  $('card').classList.toggle('ask', !!c.questions);
  $('card').classList.toggle('plan', plan);
  questionBox.replaceChildren(...(c.questions ?? []).map(questionField));
  // a long exact rule goes below the original; a wide one (*, 전부) is always on the button
  const rule = c.always ?? '';
  const longRule = rule.length > MAX_RULE && !/\*|전부/.test(rule);
  const detail = plan ? c.detail.replace(/^plan: /, '') : c.detail;
  $('card-detail').textContent = longRule ? `${detail}\n\n[계속 허용되는 명령]\n${rule}` : detail;
  $('card-detail').scrollTop = 0;
  reason.value = '';
  reason.placeholder = plan ? '고칠 점 (선택)' : '거절 이유나 다른 방법 (선택)';
  denyBtn.textContent = plan ? '더 고치기' : c.questions ? '답 안 하기' : '거절';
  allowBtn.textContent = plan ? '이대로 시작' : c.questions ? '보내기' : '허용';
  alwaysBtn.hidden = !c.always;
  closeBtn.hidden = !!c.work; // no terminal to leave it to
  alwaysBtn.textContent = longRule
    ? '이번 세션에서 똑같은 명령은 묻지 않기 (명령은 원문 아래에)'
    : `이번 세션 계속 허용: ${rule}`;
}
const cardAsks = (c: PermissionCard): string =>
  c.questions
    ? 'Claude의 질문'
    : c.tool === 'ExitPlanMode'
      ? '계획 확인'
      : (c.explain?.title ?? `허락 필요: ${c.tool}`);

const leftText = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const showTimeLeft = () => {
  if (card) $('card-left').textContent = card.work ? '' : leftText(card.ts + WAIT_MS - Date.now());
};
setInterval(showTimeLeft, 1000);

api.onRequests((list) => {
  const next = list[0];
  stage.classList.toggle('has-card', !!next);
  if (next) {
    const more = list.length > 1 ? ` (외 ${list.length - 1}건)` : '';
    $('card-title').textContent = `${next.project ? `[${next.project}] ` : ''}${cardAsks(next)}${more}`;
  }
  const isNew = next && next.id !== card?.id;
  card = next;
  if (next && isNew) {
    fillCard(next);
    // a double click on the previous card must not answer this one
    lockCard(true);
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => lockCard(false), CARD_GUARD_MS);
  }
  showTimeLeft();
});

function answer(a: PermissionAnswer): void {
  if (!card || cardLocked) return;
  lockCard(true);
  api.answerRequest(card.id, a);
}
const allow = (always: boolean) => {
  const picked = answers();
  if (picked) answer({ behavior: 'allow', always, answers: picked });
};
const deny = () => answer({ behavior: 'deny', message: reason.value.trim() });
allowBtn.addEventListener('click', () => allow(false));
alwaysBtn.addEventListener('click', () => allow(true));
denyBtn.addEventListener('click', deny);
closeBtn.addEventListener('click', () => {
  if (!card) return;
  lockCard(true);
  api.dismissRequest(card.id);
});
reason.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing && reason.value.trim()) deny();
});

// ---------- drag (main follows the cursor), click, menu, wheel (SPEC 4-2) ----------
let pressed = false;
let dragging = false;
let startX = 0;
let startY = 0;

petEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pressed = true;
  dragging = false;
  startX = e.screenX;
  startY = e.screenY;
  try {
    petEl.setPointerCapture(e.pointerId);
  } catch {
    // capture is best-effort
  }
});

petEl.addEventListener('pointermove', (e) => {
  if (!pressed || dragging) return;
  if (Math.abs(e.screenX - startX) + Math.abs(e.screenY - startY) > 3) {
    dragging = true;
    stage.classList.add('dragging');
    api.dragStart();
  }
});

function endPress(e?: Event): void {
  if (!pressed) return;
  pressed = false;
  if (e instanceof PointerEvent) {
    try {
      petEl.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
  }
  if (dragging) {
    dragging = false;
    stage.classList.remove('dragging');
    api.dragEnd();
  } else if (e?.type === 'pointerup') {
    petMe();
  }
}
petEl.addEventListener('pointerup', endPress);
petEl.addEventListener('pointercancel', endPress);
window.addEventListener('mouseup', endPress);
window.addEventListener('blur', () => {
  if (dragging) endPress();
});

petEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  api.showMenu();
});
petEl.addEventListener('dblclick', (e) => {
  e.preventDefault();
  api.openChat();
});

let wheelAt = 0;
petEl.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    // Ctrl (Windows) / Cmd (macOS; Ctrl+scroll is the OS zoom there). Trackpad pinch also arrives as ctrlKey.
    if (!e.ctrlKey && !e.metaKey) return;
    const now = Date.now();
    if (now - wheelAt < 60) return;
    wheelAt = now;
    api.petScaleStep(e.deltaY < 0 ? 1 : -1);
  },
  { passive: false },
);

$('hide-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  api.hide();
});

function petMe(): void {
  stage.classList.remove('petted');
  void stage.offsetWidth; // restart the animation
  stage.classList.add('petted');
  setTimeout(() => stage.classList.remove('petted'), 600);

  if (current === 'sleep') {
    setState('idle', pick(WAKE_LINES));
  } else if (current === 'idle' || current === 'done') {
    const line = Math.random() < 0.5 ? pick(PET_LINES) : chatterLine(character, new Date());
    showBubble(line);
    setTimeout(() => {
      if (current === 'idle') hideBubble();
    }, 2500);
    if (current === 'idle') setState('idle', line); // restarts the sleep timer
  }
}

// ---------- character ----------
api.onCharacter((c) => {
  const id = CHARACTER_IDS.includes(c.id) ? c.id : 'tofu';
  for (const k of CHARACTER_IDS) stage.classList.remove(`char-${k}`);
  stage.classList.add(`char-${id}`);
  const changed = id !== character || c.name !== petName;
  character = id;
  petName = c.name;
  if (changed) setState(current === 'sleep' ? 'idle' : current, `안녕하세요! 저는 ${josa(petName, '이에요', '예요')}`);
});

// ---------- chatter (SPEC 4-11): every 1-3 min when idle/sleep and the bubble is free ----------
function scheduleChatter(): void {
  setTimeout(
    () => {
      if (opts.chatter && bubbleHidden() && (current === 'idle' || current === 'sleep')) {
        const line = current === 'sleep' ? pick(SLEEP_LINES) : chatterLine(character, new Date());
        showBubble(line);
        setTimeout(() => {
          if (bubbleText.textContent === line) hideBubble();
        }, 5000);
      }
      scheduleChatter();
    },
    (60 + Math.random() * 120) * 1000,
  );
}

// ---------- reactions (SPEC 4-9) ----------
let reactTimer: ReturnType<typeof setTimeout> | undefined;

function playReaction(name: string): void {
  const ms = REACT_MS[name];
  if (!ms) return;
  clearTimeout(reactTimer);
  for (const c of [...stage.classList]) if (c.startsWith('react-')) stage.classList.remove(c);
  void stage.offsetWidth;
  stage.classList.add('reacting', `react-${name}`);
  if (name === 'confetti' || name === 'cheer') burstConfetti(name === 'confetti' ? 34 : 18);
  reactTimer = setTimeout(() => stage.classList.remove('reacting', `react-${name}`), ms);
}

function burstConfetti(n: number): void {
  const colors = ['#FF6F91', '#FFD54F', '#6C8CFF', '#66BB6A', '#FF8A65', '#BA68C8'];
  const r = petEl.getBoundingClientRect();
  const sr = stage.getBoundingClientRect();
  const cx = r.left - sr.left + r.width / 2;
  const cy = r.top - sr.top + r.height * 0.35;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    const ang = Math.random() * Math.PI * 2;
    const dist = 50 + Math.random() * 70;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = colors[i % colors.length] ?? '#FFD54F';
    p.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(ang) * dist * 0.6 + 60}px`);
    p.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    p.style.animationDelay = `${Math.random() * 0.15}s`;
    stage.appendChild(p);
    setTimeout(() => p.remove(), 2200);
  }
}

// ---------- season (SPEC 4-10): checked hourly ----------
function applySeason(): void {
  for (const c of ['season-santa', 'season-party', 'season-witch', 'season-on']) stage.classList.remove(c);
  const s = opts.season ? seasonFor(new Date()) : null;
  if (s) stage.classList.add(`season-${s}`, 'season-on');
}

api.onSettings((s) => {
  opts = s;
  stage.classList.toggle('fun', s.fun);
  applySeason();
});

setState('idle', '안녕하세요!');
setTimeout(() => {
  if (current === 'idle') hideBubble();
}, 3000);
scheduleChatter();
applySeason();
setInterval(applySeason, 60 * 60_000);
