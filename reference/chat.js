// Chat window (separate window; double-click the pet to open)
const NAMES = { tofu: '두부', potato: '감자', mug: '라떼', booger: '코딱이', poop: '뿌직이', sock: '킁킁이' };
let petName = '두부';
// let the pet react while we wait for an answer
function setState(state) { window.petApi.petState(state); }

window.petApi.onCharacter((c) => {
  const id = NAMES[c] ? c : 'tofu';
  Object.keys(NAMES).forEach((k) => document.body.classList.remove(`char-${k}`));
  document.body.classList.add(`char-${id}`);
  petName = NAMES[id];
});
const chatLog = document.getElementById('chat-log');
const chatForm = document.getElementById('chat-form');
const chatInput = document.getElementById('chat-input');
const chatSend = document.getElementById('chat-send');
const chatFolder = document.getElementById('chat-folder');
let asking = false;

window.petApi.onOpenChat((folder) => {
  chatFolder.textContent = folder ? `· ${folder}` : '';
  if (mode === 'code') loadTerm(termSelect.value || 'auto');
  setTimeout(() => chatInput.focus(), 50);
});
window.petApi.onCloseChat(() => window.petApi.termClose());
window.petApi.onAskFolder((folder) => {
  chatFolder.textContent = folder ? `· ${folder}` : '';
  addMsg('hint', `기준 폴더를 ${folder}(으)로 바꿨어. 새 대화로 시작할게.`);
});

document.getElementById('chat-close').addEventListener('click', () => window.petApi.closeChat());
document.getElementById('chat-new').addEventListener('click', () => {
  if (asking) return;
  window.petApi.newConversation(mode === 'claude' ? 'general' : 'code');
  if (mode === 'code') { loadTerm(termSelect.value || 'auto'); return; }
  chatLog.innerHTML = '';
  addMsg('hint', '새 대화 시작!');
  chatInput.focus();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !asking) window.petApi.closeChat();
});

function esc(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// tiny markdown: ```code```, `code`, **bold**
function renderMd(text) {
  const parts = String(text).split(/```[\w-]*\n?/);
  return parts.map((part, i) => {
    if (i % 2 === 1) return `<div class="code"><button type="button" class="copy-code">복사</button><pre>${esc(part.replace(/\n$/, ''))}</pre></div>`;
    return esc(part)
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  }).join('');
}

function addMsg(kind, text, { md = false, cost } = {}) {
  const el = document.createElement('div');
  el.className = `msg ${kind}`;
  if (md) el.innerHTML = renderMd(text);
  else el.textContent = text;
  if (typeof cost === 'number') {
    const c = document.createElement('span');
    c.className = 'cost';
    c.textContent = `$${cost.toFixed(3)}`;
    el.appendChild(c);
  }
  const log = logEl();
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

chatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    chatForm.requestSubmit();
  }
});

// ---------- mode: "claude" (general -> Claude app / web) or "code" (Claude Code answers here) ----------
let mode = 'claude';
try { mode = localStorage.getItem('petMode') || 'claude'; } catch (_) {}
const modeHint = document.getElementById('mode-hint');
function setMode(m) {
  const prev = mode;
  mode = m === 'code' ? 'code' : 'claude';
  try { localStorage.setItem('petMode', mode); } catch (_) {}
  document.body.classList.toggle('mode-claude', mode === 'claude');
  document.body.classList.toggle('mode-code', mode === 'code');
  if (mode === 'code' && prev !== 'code') loadTerm(termSelect.value || 'auto');
  if (prev === 'code' && mode !== 'code') window.petApi.termClose();
  document.querySelectorAll('.mode button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  if (mode === 'claude') {
    chatInput.placeholder = '아무거나 물어봐 (Shift+Enter 줄바꿈)';
    chatSend.textContent = asking ? '취소' : '보내기';
    modeHint.textContent = '여기서 바로 대답해줄게 (웹 검색 가능). 대화 기록·메모리가 필요하면 위 "앱으로 ↗" 눌러서 Claude 앱/웹에서 이어가.';
  } else if (mode === 'code') {
    chatInput.placeholder = '터미널 대화 보고 물어보기 (Shift+Enter 줄바꿈)';
    chatSend.textContent = asking ? '취소' : '보내기';
    modeHint.textContent = '';
  }
}
document.querySelectorAll('.mode button').forEach((b) => b.addEventListener('click', () => { setMode(b.dataset.mode); chatInput.focus(); }));

// ---------- 터미널 tab ----------
const termLog = document.getElementById('term-log');
const termSelect = document.getElementById('term-select');
let termId = null;

function ago(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.round(s / 60)}분 전`;
  if (s < 86400) return `${Math.round(s / 3600)}시간 전`;
  return `${Math.round(s / 86400)}일 전`;
}

function termItem(it) {
  const el = document.createElement('div');
  if (it.role === 'tool') {
    el.className = `tline${it.error ? ' err' : ''}`;
    el.textContent = it.error ? it.text : `· ${it.text}`;
  } else {
    el.className = `msg ${it.role === 'user' ? 'me' : 'bot'}`;
    if (it.role === 'assistant') el.innerHTML = renderMd(it.text);
    else el.textContent = it.text;
  }
  return el;
}

function logEl() { return mode === 'code' ? termLog : chatLog; }

function appendTerm(items) {
  const nearBottom = termLog.scrollHeight - termLog.scrollTop - termLog.clientHeight < 60;
  for (const it of items) termLog.appendChild(termItem(it));
  while (termLog.children.length > 400) termLog.removeChild(termLog.firstChild);
  if (nearBottom) termLog.scrollTop = termLog.scrollHeight;
}

function fillSelect(sessions, selected) {
  termSelect.innerHTML = '';
  const opts = [['auto', '자동 (최근 대화)']].concat(
    sessions.map((s) => [s.id, `${s.project || '?'} · ${ago(s.ts)}${s.ended ? ' (종료됨)' : ''}`]),
  );
  for (const [v, label] of opts) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    termSelect.appendChild(o);
  }
  termSelect.value = selected;
}

async function loadTerm(sel) {
  const r = await window.petApi.termOpen(sel);
  fillSelect(r.sessions || [], sel === 'auto' || !r.session ? 'auto' : r.session.id);
  termId = r.session ? r.session.id : null;
  termLog.innerHTML = '';
  if (!r.session) {
    const h = document.createElement('div');
    h.className = 'msg hint';
    h.textContent = '터미널 대화가 아직 없어. 터미널에서 claude 로 질문 하나 보내면 여기에 같이 떠. 지금 질문하면 내가 따로 대답해줄게.';
    termLog.appendChild(h);
    return;
  }
  if (r.truncated) {
    const h = document.createElement('div');
    h.className = 'msg hint';
    h.textContent = '(앞부분은 생략, 최근 대화만 보여줘)';
    termLog.appendChild(h);
  }
  if (r.error) appendTerm([{ role: 'tool', text: r.error, error: true }]);
  appendTerm(r.items || []);
  termLog.scrollTop = termLog.scrollHeight;
}

termSelect.addEventListener('change', () => { window.petApi.newConversation('code'); loadTerm(termSelect.value); });
window.petApi.onTermAppend(({ id, items }) => { if (mode === 'code' && id === termId) appendTerm(items); });
window.petApi.onTermReload(() => { if (mode === 'code' && !asking) loadTerm(termSelect.value || 'auto'); });

setMode(mode);

chatForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (asking) {
    window.petApi.cancelAsk();
    return;
  }
  const q = chatInput.value.trim();
  if (!q) return;
  chatInput.value = '';
  const fork = mode === 'code' ? termId : null;
  addMsg(fork ? 'me mine' : 'me', q);
  const waiting = addMsg('hint', fork ? '터미널 대화 내용 보고 생각 중...' : `${petName}가 생각 중...`);

  asking = true;
  chatSend.textContent = '취소';
  chatSend.classList.add('cancel');
  setState('thinking');

  const r = await window.petApi.ask(q, mode === 'claude' ? { kind: 'general' } : { forkFrom: fork });

  asking = false;
  chatSend.textContent = '보내기';
  chatSend.classList.remove('cancel');
  waiting.remove();

  if (r.ok) {
    addMsg('bot', r.text || '(빈 답변)', { md: true, cost: r.cost });
    setState('done');
  } else {
    addMsg('err', r.error || '실패했어');
    setState('error');
  }
  chatInput.focus();
});


// "앱으로 ↗": open Claude app / claude.ai (with the typed question, if any)
document.getElementById('open-app').addEventListener('click', async () => {
  const q = chatInput.value.trim();
  const r = await window.petApi.openGeneral(q);
  if (r.ok) {
    if (q) chatInput.value = '';
    addMsg('hint', q ? `${r.where}에서 질문 채워서 열었어. 안 채워져 있으면 Ctrl+V.` : `${r.where}에서 새 채팅 열었어.`);
  } else addMsg('err', r.error || '열기 실패');
});

document.getElementById('chat-home').addEventListener('click', () => window.petApi.resetAll());

// copy button on code blocks
document.addEventListener('click', (e) => {
  const btn = e.target.closest('.copy-code');
  if (!btn) return;
  const pre = btn.parentElement.querySelector('pre');
  window.petApi.copy(pre ? pre.textContent : '');
  btn.textContent = '복사됨!';
  setTimeout(() => { btn.textContent = '복사'; }, 1500);
});
