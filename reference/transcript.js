// Reads Claude Code conversation files (JSONL) for the "터미널" tab.
// Pure Node so it can be tested without Electron.
const fs = require('fs');
const path = require('path');
const os = require('os');

const SESSIONS_FILE = path.join(os.homedir(), '.claude-pet', 'sessions.json');
const TAIL_BYTES = 800000;
const MAX_ITEMS = 300;

const PET_SESSIONS_FILE = path.join(os.homedir(), '.claude-pet', 'pet-sessions.json');
const PROJECTS_DIR = path.join(os.homedir(), '.claude', 'projects');

// conversations the pet itself made (Code tab questions) -> hide them from the list
function petSessionIds() {
  try { return new Set(JSON.parse(fs.readFileSync(PET_SESSIONS_FILE, 'utf8'))); } catch (_) { return new Set(); }
}
function rememberPetSession(id) {
  if (!id) return;
  const ids = [...petSessionIds(), id].slice(-200);
  try {
    fs.mkdirSync(path.dirname(PET_SESSIONS_FILE), { recursive: true });
    fs.writeFileSync(PET_SESSIONS_FILE, JSON.stringify(ids));
  } catch (_) {}
}

// find the folder a conversation was started in (first lines contain "cwd")
function readCwd(file) {
  try {
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(65536);
    const n = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    for (const l of buf.slice(0, n).toString('utf8').split('\n')) {
      try { const e = JSON.parse(l); if (e.cwd) return e.cwd; } catch (_) {}
    }
  } catch (_) {}
  return '';
}

// scan ~/.claude/projects for the most recently updated conversations
// (works for conversations that were already running before the pet started)
function scanProjects(limit = 12) {
  const found = [];
  let dirs = [];
  try { dirs = fs.readdirSync(PROJECTS_DIR); } catch (_) { return found; }
  for (const d of dirs) {
    const full = path.join(PROJECTS_DIR, d);
    let files = [];
    try { files = fs.readdirSync(full).filter((f) => f.endsWith('.jsonl')); } catch (_) { continue; }
    for (const f of files) {
      try {
        const st = fs.statSync(path.join(full, f));
        if (st.size > 0) found.push({ id: f.slice(0, -6), transcript: path.join(full, f), ts: st.mtimeMs, dir: d });
      } catch (_) {}
    }
  }
  found.sort((a, b) => b.ts - a.ts);
  return found.slice(0, limit).map((s) => {
    const cwd = readCwd(s.transcript);
    return { id: s.id, transcript: s.transcript, ts: s.ts, cwd, project: cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() : s.dir };
  });
}

function listSessions() {
  const byId = new Map();
  for (const s of scanProjects()) byId.set(s.id, s);
  let ss = {};
  try { ss = JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8')); } catch (_) {}
  for (const [id, v] of Object.entries(ss)) {
    const prev = byId.get(id) || {};
    let mtime = 0;
    try { mtime = fs.statSync(v.transcript).mtimeMs; } catch (_) {}
    byId.set(id, { ...prev, id, ...v, ts: Math.max(v.ts || 0, prev.ts || 0, mtime) });
  }
  const pet = petSessionIds();
  return [...byId.values()]
    .filter((s) => s.transcript && !pet.has(s.id) && fs.existsSync(s.transcript))
    .sort((a, b) => b.ts - a.ts);
}

function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function cleanUserText(t) {
  t = String(t || '');
  const cmd = t.match(/<command-name>([^<]*)<\/command-name>/);
  if (cmd) {
    const args = (t.match(/<command-args>([^<]*)<\/command-args>/) || [])[1] || '';
    return `${cmd[1].trim()} ${args.trim()}`.trim();
  }
  if (/^\s*<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)/.test(t)) return '';
  t = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '');
  const bash = t.match(/^\s*<bash-input>([\s\S]*?)<\/bash-input>/);
  if (bash) return `! ${bash[1].trim()}`;
  return t.trim();
}

function toolSummary(name, input = {}) {
  const file = input.file_path || input.notebook_path || input.path;
  let v = file
    ? String(file).split(/[\\/]/).pop()
    : input.command || input.pattern || input.url || input.query || input.description || input.prompt || '';
  if (typeof v !== 'string') v = '';
  return clip(`${name}${v ? ': ' + v : ''}`, 90);
}

// one JSONL entry -> zero or more display items
function parseEntry(e) {
  if (!e || (e.type !== 'user' && e.type !== 'assistant')) return [];
  if (e.isMeta || e.isSidechain) return [];
  const c = e.message && e.message.content;
  const ts = e.timestamp ? Date.parse(e.timestamp) || null : null;
  const items = [];
  const blocks = Array.isArray(c) ? c : typeof c === 'string' ? [{ type: 'text', text: c }] : [];

  if (e.type === 'user') {
    const text = blocks.filter((b) => b.type === 'text').map((b) => b.text).join('\n');
    const t = cleanUserText(text);
    if (t) items.push({ role: 'user', text: t, ts });
    for (const b of blocks) {
      if (b.type === 'tool_result' && b.is_error) {
        const r = Array.isArray(b.content) ? b.content.map((x) => x.text || '').join(' ') : b.content;
        items.push({ role: 'tool', text: `⚠ ${clip(r, 90)}`, error: true, ts });
      }
    }
  } else {
    for (const b of blocks) {
      if (b.type === 'text' && b.text && b.text.trim()) items.push({ role: 'assistant', text: b.text.trim(), ts });
      else if (b.type === 'tool_use') items.push({ role: 'tool', text: toolSummary(b.name, b.input), ts });
    }
  }
  return items;
}

function parseLines(lines) {
  const out = [];
  for (const l of lines) {
    if (!l.trim()) continue;
    try { out.push(...parseEntry(JSON.parse(l))); } catch (_) {}
  }
  return out;
}

// read the end of a conversation file
function readTail(file) {
  const size = fs.statSync(file).size;
  const start = Math.max(0, size - TAIL_BYTES);
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(size - start);
  fs.readSync(fd, buf, 0, buf.length, start);
  fs.closeSync(fd);
  const lines = buf.toString('utf8').split('\n');
  if (start > 0) lines.shift(); // first line may be cut
  const items = parseLines(lines);
  return { items: items.slice(-MAX_ITEMS), pos: size, truncated: start > 0 || items.length > MAX_ITEMS };
}

// follow a file: call onItems(newItems) as lines are appended
function follow(file, startPos, onItems, onReset) {
  let pos = startPos;
  let rest = '';
  const timer = setInterval(() => {
    let size;
    try { size = fs.statSync(file).size; } catch (_) { return; }
    if (size < pos) { pos = 0; rest = ''; if (onReset) onReset(); return; } // file rewritten
    if (size === pos) return;
    const fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(size - pos);
    fs.readSync(fd, buf, 0, buf.length, pos);
    fs.closeSync(fd);
    pos = size;
    const lines = (rest + buf.toString('utf8')).split('\n');
    rest = lines.pop(); // keep a half-written last line for next time
    const items = parseLines(lines);
    if (items.length) onItems(items);
  }, 500);
  return () => clearInterval(timer);
}

module.exports = { listSessions, readTail, follow, parseEntry, rememberPetSession };
