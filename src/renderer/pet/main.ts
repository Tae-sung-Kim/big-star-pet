// Pet renderer: applies Claude Code state, handles click/drag/wheel, reactions, season, chatter.
import {
  CHARACTER_IDS,
  type CharacterId,
  type IncomingState,
  type PermissionBehavior,
  type PermissionCard,
  type PetStateName,
  WAIT_MS,
} from '@shared/types';
import { josa } from '../josa';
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
  else if (current === 'error') stateTimer = setTimeout(() => setState('working', '이어서 진행 중'), ERROR_TO_WORK_MS);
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
const CARD_GUARD_MS = 600;
let card: PermissionCard | undefined;
let cardTimer: ReturnType<typeof setTimeout> | undefined;

const lockCard = (locked: boolean) => {
  allowBtn.disabled = locked;
  denyBtn.disabled = locked;
};

const showTimeLeft = () => {
  if (card) $('card-left').textContent = `${Math.max(0, Math.ceil((card.ts + WAIT_MS - Date.now()) / 1000))}초`;
};
setInterval(showTimeLeft, 1000);

api.onRequests((list) => {
  const next = list[0];
  stage.classList.toggle('has-card', !!next);
  if (next) {
    const more = list.length > 1 ? ` (외 ${list.length - 1}건)` : '';
    $('card-title').textContent = `${next.project ? `[${next.project}] ` : ''}허락 필요: ${next.tool}${more}`;
  }
  if (next && next.id !== card?.id) {
    $('card-detail').textContent = next.detail;
    $('card-detail').scrollTop = 0;
    // a double click on the previous card must not answer this one
    lockCard(true);
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => lockCard(false), CARD_GUARD_MS);
  }
  card = next;
  showTimeLeft();
});

function answer(behavior: PermissionBehavior): void {
  if (!card) return;
  lockCard(true);
  api.answerRequest(card.id, behavior);
}
allowBtn.addEventListener('click', () => answer('allow'));
denyBtn.addEventListener('click', () => answer('deny'));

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
