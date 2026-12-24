// Claude Code conversation files (JSONL) for the chat Code tab (SPEC 5-4). fs only, no Electron.
import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from '@shared/files';
import { paths } from '@shared/paths';
import type { Sessions, TermSession, TranscriptItem } from '@shared/types';

export const TAIL_BYTES = 800_000;
const MAX_ITEMS = 300;
const SCAN_LIMIT = 12;
const PET_SESSIONS_MAX = 200;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const lastPart = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? '';
const clip = (s: string, n: number): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

function readBytes(file: string, start: number, length: number): Buffer {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const n = readSync(fd, buf, 0, length, start);
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

// ---------- sessions the pet made itself (hidden from the list) ----------
export function petSessionIds(): Set<string> {
  const ids = readJson(paths.petSessions(), []);
  return new Set(Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : []);
}

export function rememberPetSession(id: string): void {
  if (!id) return;
  try {
    writeJsonAtomic(paths.petSessions(), [...petSessionIds(), id].slice(-PET_SESSIONS_MAX));
  } catch {
    // best effort
  }
}

// ---------- session list ----------
/** The folder a conversation was started in: first `cwd` field in the first 64KB. */
function readCwd(file: string): string {
  try {
    for (const l of readBytes(file, 0, 65_536).toString('utf8').split('\n')) {
      try {
        const cwd = str((JSON.parse(l) as { cwd?: unknown }).cwd);
        if (cwd) return cwd;
      } catch {
        // partial or non-JSON line
      }
    }
  } catch {
    // unreadable
  }
  return '';
}

/** Most recently written conversations under ~/.claude/projects (works for ones started before the pet). */
function scanProjects(): TermSession[] {
  const found: { id: string; transcript: string; ts: number; dir: string }[] = [];
  let dirs: string[] = [];
  try {
    dirs = readdirSync(paths.projects());
  } catch {
    return [];
  }
  for (const d of dirs) {
    const full = join(paths.projects(), d);
    let files: string[] = [];
    try {
      files = readdirSync(full).filter((f) => f.endsWith('.jsonl'));
    } catch {
      continue;
    }
    for (const f of files) {
      try {
        const st = statSync(join(full, f));
        if (st.size > 0) found.push({ id: f.slice(0, -6), transcript: join(full, f), ts: st.mtimeMs, dir: d });
      } catch {
        // vanished
      }
    }
  }
  return found
    .sort((a, b) => b.ts - a.ts)
    .slice(0, SCAN_LIMIT)
    .map((s) => {
      const cwd = readCwd(s.transcript);
      return { id: s.id, transcript: s.transcript, ts: s.ts, cwd, project: cwd ? lastPart(cwd) : s.dir };
    });
}

/** Scan + sessions.json merged, without pet-made or missing ones, newest first. */
export function listSessions(): TermSession[] {
  const byId = new Map<string, TermSession>();
  for (const s of scanProjects()) byId.set(s.id, s);
  const raw = readJson(paths.sessions(), {});
  const known = raw && typeof raw === 'object' ? (raw as Sessions) : {};
  for (const [id, v] of Object.entries(known)) {
    if (!v || typeof v.transcript !== 'string') continue;
    const prev = byId.get(id);
    let mtime = 0;
    try {
      mtime = statSync(v.transcript).mtimeMs;
    } catch {
      // missing → filtered below
    }
    byId.set(id, { ...prev, ...v, id, ts: Math.max(v.ts || 0, prev?.ts ?? 0, mtime) });
  }
  const pet = petSessionIds();
  return [...byId.values()]
    .filter((s) => s.transcript && !pet.has(s.id) && existsSync(s.transcript))
    .sort((a, b) => b.ts - a.ts);
}

// ---------- JSONL entry → display items ----------
function cleanUserText(t: string): string {
  const cmd = /<command-name>([^<]*)<\/command-name>/.exec(t);
  if (cmd) {
    const args = /<command-args>([^<]*)<\/command-args>/.exec(t)?.[1] ?? '';
    return `${(cmd[1] ?? '').trim()} ${args.trim()}`.trim();
  }
  if (/^\s*<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)/.test(t)) return '';
  const noReminders = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '');
  const bash = /^\s*<bash-input>([\s\S]*?)<\/bash-input>/.exec(noReminders);
  if (bash) return `! ${(bash[1] ?? '').trim()}`;
  return noReminders.trim();
}

function toolSummary(name: string, input: Record<string, unknown>): string {
  const file = str(input.file_path) || str(input.notebook_path) || str(input.path);
  const v = file
    ? lastPart(file)
    : str(input.command) ||
      str(input.pattern) ||
      str(input.url) ||
      str(input.query) ||
      str(input.description) ||
      str(input.prompt);
  return clip(`${name}${v ? `: ${v}` : ''}`, 90);
}

interface Block {
  type?: string;
  text?: unknown;
  name?: unknown;
  input?: unknown;
  is_error?: unknown;
  content?: unknown;
}

export function parseEntry(e: unknown): TranscriptItem[] {
  if (!e || typeof e !== 'object') return [];
  const entry = e as {
    type?: unknown;
    isMeta?: unknown;
    isSidechain?: unknown;
    timestamp?: unknown;
    message?: unknown;
  };
  if (entry.type !== 'user' && entry.type !== 'assistant') return [];
  if (entry.isMeta || entry.isSidechain) return [];
  const c = (entry.message as { content?: unknown } | undefined)?.content;
  const ts = typeof entry.timestamp === 'string' ? Date.parse(entry.timestamp) || null : null;
  const blocks: Block[] = Array.isArray(c) ? c : typeof c === 'string' ? [{ type: 'text', text: c }] : [];
  const items: TranscriptItem[] = [];

  if (entry.type === 'user') {
    const text = cleanUserText(
      blocks
        .filter((b) => b?.type === 'text')
        .map((b) => str(b.text))
        .join('\n'),
    );
    if (text) items.push({ role: 'user', text, ts });
    for (const b of blocks) {
      if (b?.type !== 'tool_result' || !b.is_error) continue;
      const r = Array.isArray(b.content)
        ? b.content.map((x: { text?: unknown }) => str(x?.text)).join(' ')
        : str(b.content);
      items.push({ role: 'tool', text: `⚠ ${clip(r, 90)}`, error: true, ts });
    }
  } else {
    for (const b of blocks) {
      const text = str(b?.text).trim();
      if (b?.type === 'text' && text) items.push({ role: 'assistant', text, ts });
      else if (b?.type === 'tool_use') {
        const input = b.input && typeof b.input === 'object' ? (b.input as Record<string, unknown>) : {};
        items.push({ role: 'tool', text: toolSummary(str(b.name), input), ts });
      }
    }
  }
  return items;
}

function parseLines(lines: string[]): TranscriptItem[] {
  const out: TranscriptItem[] = [];
  for (const l of lines) {
    if (!l.trim()) continue;
    try {
      out.push(...parseEntry(JSON.parse(l)));
    } catch {
      // not JSON
    }
  }
  return out;
}

// ---------- reading ----------
/** Last 800KB of a conversation (first line dropped — it may be cut), last 300 items. */
export function readTail(file: string): { items: TranscriptItem[]; pos: number; truncated: boolean } {
  const size = statSync(file).size;
  const start = Math.max(0, size - TAIL_BYTES);
  const lines = readBytes(file, start, size - start)
    .toString('utf8')
    .split('\n');
  if (start > 0) lines.shift();
  const items = parseLines(lines);
  return { items: items.slice(-MAX_ITEMS), pos: size, truncated: start > 0 || items.length > MAX_ITEMS };
}

/**
 * Returns a function that reads what was appended since the last call.
 * A half-written last line is kept for next time; a shrunk file means "start over" (reset).
 */
export function createReader(file: string, startPos: number): () => { items: TranscriptItem[]; reset: boolean } {
  let pos = startPos;
  let rest = '';
  return () => {
    let size: number;
    try {
      size = statSync(file).size;
    } catch {
      return { items: [], reset: false };
    }
    if (size < pos) {
      pos = 0;
      rest = '';
      return { items: [], reset: true };
    }
    if (size === pos) return { items: [], reset: false };
    const chunk = readBytes(file, pos, size - pos).toString('utf8');
    pos = size;
    const lines = (rest + chunk).split('\n');
    rest = lines.pop() ?? '';
    return { items: parseLines(lines), reset: false };
  };
}

/** Poll every 500ms. Returns a stop function. */
export function follow(
  file: string,
  startPos: number,
  onItems: (items: TranscriptItem[]) => void,
  onReset: () => void,
): () => void {
  const read = createReader(file, startPos);
  const timer = setInterval(() => {
    const r = read();
    if (r.reset) onReset();
    else if (r.items.length) onItems(r.items);
  }, 500);
  return () => clearInterval(timer);
}
