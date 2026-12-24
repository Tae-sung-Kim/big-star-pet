// Renderer: applies Claude Code state to the pet
const stage = document.getElementById('stage');
const bubble = document.getElementById('bubble');
const bubbleText = document.getElementById('bubble-text');
const petEl = document.getElementById('pet');

const STATES = ['idle', 'thinking', 'working', 'done', 'waiting', 'error', 'sleep'];
const DONE_TO_IDLE_MS = 8000;       // after "done", relax back to idle
const ERROR_TO_WORK_MS = 4000;      // error face for a moment, then keep working
const IDLE_TO_SLEEP_MS = 5 * 60000; // fall asleep after 5 min of nothing
const STALE_WORK_MS = 10 * 60000;   // "working" with no update for 10 min -> idle

const NAMES = { tofu: '두부', potato: '감자', mug: '라떼', booger: '코딱이', poop: '뿌직이', sock: '킁킁이' };
let petName = '두부';
const PET_LINES = ['헤헤, 간지러워!', '코딩 화이팅!', '커밋은 했어?', '물 한 잔 마시자', '오늘도 수고했어', '스트레칭 한 번!',
  '찌르지 마… 버그 나와', '나 지금 쉬는 중인데?', '한 번만 더 누르면 커밋한다', '꺄르르', '오늘 코드 예쁘다', '어깨 펴!'];

let current = 'idle';
let timer = null;
let lastUpdate = Date.now();

function setState(state, message, { keepBubble = true } = {}) {
  if (!STATES.includes(state)) state = 'idle';
  current = state;
  STATES.forEach((s) => stage.classList.remove(`state-${s}`));
  stage.classList.add(`state-${state}`);

  if (message && keepBubble) {
    bubbleText.textContent = message;
    bubble.classList.remove('hidden');
  } else {
    bubble.classList.add('hidden');
  }

  clearTimeout(timer);
  if (state === 'done') {
    timer = setTimeout(() => setState('idle', ''), DONE_TO_IDLE_MS);
  } else if (state === 'error') {
    timer = setTimeout(() => setState('working', '이어서 진행 중'), ERROR_TO_WORK_MS);
  } else if (state === 'idle') {
    timer = setTimeout(() => setState('sleep', '쿨쿨...'), IDLE_TO_SLEEP_MS);
  } else if (state === 'sleep') {
    timer = setTimeout(() => bubble.classList.add('hidden'), 4000);
  }
}

// ---------- per-terminal info: which project, how long it has been working ----------
const sessions = new Map(); // session -> { project, last, start }
let shown = { session: null, base: '' };
const ACTIVE_MS = 10 * 60000;

function multipleActive(now) {
  let n = 0;
  for (const v of sessions.values()) if (now - v.last < ACTIVE_MS) n++;
  return n > 1;
}
function minutes(ms) { return Math.floor(ms / 60000); }

function labelFor(s, now) {
  const v = s.session ? sessions.get(s.session) : null;
  let msg = s.message || '';
  if (v && v.start && ['thinking', 'working', 'waiting', 'error'].includes(s.state)) {
    const m = minutes(now - v.start);
    if (m >= 1) msg += ` · ${m}분째`;
  }
  const prefix = s.project && multipleActive(now) ? `[${s.project}] ` : '';
  return prefix + msg;
}

window.petApi.onState((s) => {
  console.log('[pet] state received', s);
  if (!s || !s.state) return;
  lastUpdate = s.ts || Date.now();
  // ignore very old states (e.g. app started long after the last event)
  if (Date.now() - lastUpdate > STALE_WORK_MS && ['working', 'thinking', 'waiting'].includes(s.state)) {
    setState('idle', '');
    return;
  }
  const now = Date.now();
  if (s.session && !s.local) {
    const v = sessions.get(s.session) || { start: null };
    v.project = s.project;
    v.last = now;
    if (s.event === 'UserPromptSubmit' || (!v.start && ['thinking', 'working'].includes(s.state))) v.start = now;
    let took = 0;
    if (s.event === 'Stop' && v.start) { took = now - v.start; v.start = null; }
    if (s.event === 'SessionEnd') v.start = null;
    sessions.set(s.session, v);
    if (took >= 60000) s = { ...s, message: `${s.message} (${minutes(took)}분 걸림)` };
  }
  shown = { session: s.session, base: s };
  setState(s.state, labelFor(s, now));
  if (s.reaction && reactionsOn) playReaction(s.reaction);
});

// keep "n분째" fresh while working
setInterval(() => {
  if (!shown.base || !['thinking', 'working'].includes(current) || bubble.classList.contains('hidden')) return;
  bubbleText.textContent = labelFor(shown.base, Date.now());
}, 15000);

// safety net: stuck in working/thinking for too long -> idle
setInterval(() => {
  if (['working', 'thinking'].includes(current) && Date.now() - lastUpdate > STALE_WORK_MS) {
    setState('idle', '');
  }
}, 30000);

// ---------- drag to move, click to pet, right-click for menu ----------
// The main process moves the window to follow the cursor (works on Win + Mac).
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
  try { petEl.setPointerCapture(e.pointerId); } catch (_) {}
});

petEl.addEventListener('pointermove', (e) => {
  if (!pressed || dragging) return;
  if (Math.abs(e.screenX - startX) + Math.abs(e.screenY - startY) > 3) {
    dragging = true;
    stage.classList.add('dragging');
    window.petApi.dragStart();
  }
});

function endPress(e) {
  if (!pressed) return;
  pressed = false;
  try { if (e && e.pointerId != null) petEl.releasePointerCapture(e.pointerId); } catch (_) {}
  if (dragging) {
    dragging = false;
    stage.classList.remove('dragging');
    window.petApi.dragEnd();
  } else if (e && e.type === 'pointerup') {
    petMomo();
  }
}
petEl.addEventListener('pointerup', endPress);
petEl.addEventListener('pointercancel', endPress);
window.addEventListener('mouseup', endPress);
window.addEventListener('blur', () => { if (dragging) endPress(); });

petEl.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  window.petApi.showMenu();
});

// small hide button (appears on hover)
document.getElementById('hide-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  window.petApi.hide();
});

function petMomo() {
  stage.classList.remove('petted');
  void stage.offsetWidth; // restart animation
  stage.classList.add('petted');
  setTimeout(() => stage.classList.remove('petted'), 600);

  if (current === 'sleep') {
    setState('idle', pick(['앗, 깼다!', '5분만 더…', '꿈에서 버그 잡고 있었는데!', '나 안 잤어. 눈만 감았어']));
  } else if (current === 'idle' || current === 'done') {
    bubbleText.textContent = Math.random() < 0.5 ? pick(PET_LINES) : chatterLine();
    bubble.classList.remove('hidden');
    setTimeout(() => { if (current === 'idle') bubble.classList.add('hidden'); }, 2500);
    if (current === 'idle') setState('idle', bubbleText.textContent); // resets sleep timer
  }
}

window.petApi.onCharacter((c) => {
  const id = NAMES[c] ? c : 'tofu';
  Object.keys(NAMES).forEach((k) => stage.classList.remove(`char-${k}`));
  stage.classList.add(`char-${id}`);
  currentChar = id;
  const changed = petName !== NAMES[id];
  petName = NAMES[id];
  if (changed) setState(current === 'sleep' ? 'idle' : current, `안녕! 나는 ${petName}야`);
});

setState('idle', '안녕!');
setTimeout(() => { if (current === 'idle') bubble.classList.add('hidden'); }, 3000);


// double-click -> open the chat window
petEl.addEventListener('dblclick', (e) => {
  e.preventDefault();
  window.petApi.openChat();
});

// mouse wheel on the pet -> bigger / smaller
let wheelLock = 0;
petEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  const now = Date.now();
  if (now - wheelLock < 60) return;
  wheelLock = now;
  window.petApi.petScaleStep(e.deltaY < 0 ? 1 : -1);
}, { passive: false });


// ======================================================================
// Settings (menu) + idle chatter: random funny lines when nothing is going on
// ======================================================================
const pick = (a) => a[Math.floor(Math.random() * a.length)];
let chatterOn = true;
let currentChar = 'tofu';

const DEV_LINES = [
  '커밋 메시지에 "fix"만 쓰지 마…', 'console.log 다 지웠지?', '버그 아니고 기능이야. 그렇다고 해',
  'Ctrl+S 눌렀어?', '오늘의 운세: 머지 충돌 주의', 'it works on my machine ✨', 'git push --force 는 사랑이 아니야',
  '세미콜론 하나에 3시간 쓴 적 있지?', "1 + '1' = '11' … 자바스크립트 너란 녀석", 'node_modules 무게 = 블랙홀',
  '리팩토링은… 다음 생에', 'TODO 주석이 벌써 몇 개야', '변수 이름 짓기가 제일 어려워', 'Stack Overflow 열었지? 다 보여',
  '타입 에러는 친구야. 친구야…', '지금 아무것도 안 하는 중. 너도?', '나 방금 빈둥거리기 레벨업 함', 'CSS 가운데 정렬 성공하면 소원 빌어',
  '테스트 코드는 짰어? …나도 안 짰어', '어제의 내가 짠 코드가 제일 무서워', '배포 버튼은 무겁게 누르자', '오늘도 무사히 퇴근 기원',
];
const SLEEP_LINES = ['음냐… 버그 잡았다…', 'zzZ… 배포… 성공…', '드르렁… 세미콜론…', '…5분만…'];
const CHAR_LINES = {
  tofu: ['나 두부. 멘탈도 두부', '세게 누르면 부서져…', '간장 한 방울이 내 자존심', '말랑말랑한 코드가 좋아'],
  potato: ['감자는 오늘도 굴러간다', '나 원래 고구마 아님', '튀겨지기 싫어…', '감자칩 될 바엔 개발자 할래'],
  mug: ['카페인 충전 100%', '나 식기 전에 일 끝내', '리필은 셀프', '오늘 몇 잔째야?'],
  booger: ['방금 콧구멍에서 탈출함', '손가락 조심해. 나 끈적해', '나 끈적해서 버그도 붙잡음', '휴지 말고 나를 봐줘',
    '책상 밑에 붙이지 마…', '코 파다가 코딩하면 안 돼', '나는야 자연산', '에취! …아 미안'],
  poop: ['뿌직!', '코드가 똥이라고? 나한텐 칭찬이야', '물 내리지 마…', '냄새는 기분 탓이야', '레거시 코드… 나랑 친척이래',
    '파리야 그만 따라와', '똥손이라고? 나 손 없는데', '오늘 쾌변하셨나요?'],
  sock: ['세탁기 가기 싫어', '짝 잃은 양말… 그게 나야', '킁킁… 내 냄새 아님', '빨래통 탈출 3일차',
    '발가락 삐져나온 거 모른 척해줘', '냄새도 실력이야', '건조기는 무서워', '어제 신었던 거 아니야… 그제야'],
};

function chatterLine() {
  const now = new Date();
  const h = now.getHours();
  const day = now.getDay(); // 0 sun ... 5 fri
  const timed = [];
  if (h >= 8 && h < 10) timed.push('커피 수혈 시간', '아침부터 코딩? 멋있다');
  if (h >= 11 && h < 12) timed.push('점심 메뉴 고민 중… 너는?');
  if (h >= 12 && h < 13) timed.push('점심시간! 코드는 도망 안 가', '밥은 먹고 하자');
  if (h >= 14 && h < 16) timed.push('3시의 졸음… 버텨!', '당 떨어진다… 간식?');
  if (h >= 17 && h < 19) timed.push('퇴근각 재는 중?', '저녁 뭐 먹어?');
  if (h >= 21 || h < 2) timed.push('밤 코딩 감성 인정', '이 시간에 짠 코드는 내일 다시 보기');
  if (h >= 2 && h < 6) timed.push('지금 몇 시인지 알아…?', '새벽 코딩은 버그를 부른대', '자자… 진짜로…');
  if (day === 1 && h < 12) timed.push('월요일… 화이팅…');
  if (day === 5) timed.push('불금이다! 배포는 하지 말자', '금요일 배포 = 주말 출근');
  if (day === 0 || day === 6) timed.push('주말에도 코딩? 진짜 멋있다', '주말인데… 쉬어도 돼');
  const pool = [...DEV_LINES, ...(CHAR_LINES[currentChar] || []), ...timed, ...timed];
  return pick(pool);
}

let chatterTimer = null;
function scheduleChatter() {
  clearTimeout(chatterTimer);
  const wait = (60 + Math.random() * 120) * 1000; // every 1-3 min
  chatterTimer = setTimeout(() => {
    const free = bubble.classList.contains('hidden');
    if (chatterOn && free && (current === 'idle' || current === 'sleep')) {
      const line = current === 'sleep' ? pick(SLEEP_LINES) : chatterLine();
      bubbleText.textContent = line;
      bubble.classList.remove('hidden');
      setTimeout(() => { if (bubbleText.textContent === line) bubble.classList.add('hidden'); }, 5000);
    }
    scheduleChatter();
  }, wait);
}
scheduleChatter();

window.petApi.onSettings((s) => {
  stage.classList.toggle('fun', s.fun !== false);
  chatterOn = s.chatter !== false;
});


// ======================================================================
// Reactions + season costumes
// ======================================================================
let reactionsOn = true;
let reactTimer = null;
const REACT_MS = { confetti: 2600, cheer: 2600, rocket: 1800, despair: 3200, scream: 1800, faint: 2700 };

function playReaction(name) {
  if (!REACT_MS[name]) return;
  clearTimeout(reactTimer);
  [...stage.classList].filter((c) => c.startsWith('react-')).forEach((c) => stage.classList.remove(c));
  void stage.offsetWidth;
  stage.classList.add('reacting', `react-${name}`);
  if (name === 'confetti' || name === 'cheer') burstConfetti(name === 'confetti' ? 34 : 18);
  reactTimer = setTimeout(() => stage.classList.remove('reacting', `react-${name}`), REACT_MS[name]);
}

function burstConfetti(n) {
  const colors = ['#FF6F91', '#FFD54F', '#6C8CFF', '#66BB6A', '#FF8A65', '#BA68C8'];
  const rect = petEl.getBoundingClientRect();
  const stageRect = stage.getBoundingClientRect();
  const cx = rect.left - stageRect.left + rect.width / 2;
  const cy = rect.top - stageRect.top + rect.height * 0.35;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('div');
    p.className = 'confetti-piece';
    const ang = Math.random() * Math.PI * 2;
    const dist = 50 + Math.random() * 70;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--dx', `${Math.cos(ang) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(ang) * dist * 0.6 + 60}px`);
    p.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    p.style.animationDelay = `${Math.random() * 0.15}s`;
    stage.appendChild(p);
    setTimeout(() => p.remove(), 2200);
  }
}

let seasonOn = true;
function seasonFor(d = new Date()) {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  if (m === 12) return 'santa';
  if (m === 1 && day <= 15) return 'party';
  if (m === 10 && day >= 20) return 'witch';
  return null;
}
function applySeason() {
  ['season-santa', 'season-party', 'season-witch', 'season-on'].forEach((c) => stage.classList.remove(c));
  const s = seasonOn ? seasonFor() : null;
  if (s) stage.classList.add(`season-${s}`, 'season-on');
}
applySeason();
setInterval(applySeason, 60 * 60000);

window.petApi.onSettings((s) => {
  reactionsOn = s.reactions !== false;
  seasonOn = s.season !== false;
  applySeason();
});
