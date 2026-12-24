import { appendFileSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createReader,
  listSessions,
  parseEntry,
  readTail,
  rememberSession,
  sessionIds,
  TAIL_BYTES,
} from '../../src/main/transcript';

const user = (content: unknown, extra: object = {}) => ({ type: 'user', message: { content }, ...extra });
const asst = (content: unknown, extra: object = {}) => ({ type: 'assistant', message: { content }, ...extra });
const texts = (e: object) => parseEntry(e).map((i) => [i.role, i.text, i.error ?? false]);

import { paths } from '../../src/shared/paths';

describe('parseEntry: SPEC 5-4 table', () => {
  it('ignores meta, sidechain and other types', () => {
    expect(parseEntry(user('x', { isMeta: true }))).toEqual([]);
    expect(parseEntry(asst([{ type: 'text', text: 'x' }], { isSidechain: true }))).toEqual([]);
    expect(parseEntry({ type: 'summary', summary: 'x' })).toEqual([]);
    expect(parseEntry(null)).toEqual([]);
  });

  it('user text, with system reminders removed', () => {
    expect(texts(user('hello <system-reminder>secret</system-reminder>world'))).toEqual([
      ['user', 'hello world', false],
    ]);
    expect(
      texts(
        user([
          { type: 'text', text: 'a' },
          { type: 'text', text: 'b' },
        ]),
      ),
    ).toEqual([['user', 'a\nb', false]]);
  });

  it('slash commands → "/x y"', () => {
    expect(
      texts(
        user(
          '<command-name>/compact</command-name><command-message>c</command-message><command-args>keep it</command-args>',
        ),
      ),
    ).toEqual([['user', '/compact keep it', false]]);
    expect(texts(user('<command-name>/clear</command-name><command-args></command-args>'))).toEqual([
      ['user', '/clear', false],
    ]);
  });

  it('local command output is ignored', () => {
    for (const tag of ['local-command-stdout', 'local-command-stderr', 'bash-stdout', 'bash-stderr']) {
      expect(parseEntry(user(`<${tag}>out</${tag}>`))).toEqual([]);
    }
  });

  it('bash input → "! cmd"', () => {
    expect(texts(user('<bash-input>ls -la</bash-input>'))).toEqual([['user', '! ls -la', false]]);
  });

  it('tool_result errors → red line with 90 chars', () => {
    const long = 'e'.repeat(200);
    const items = parseEntry(
      user([
        { type: 'tool_result', is_error: true, content: 'boom' },
        { type: 'tool_result', is_error: true, content: [{ type: 'text', text: long }] },
        { type: 'tool_result', content: 'fine' },
      ]),
    );
    expect(items.map((i) => [i.role, i.error])).toEqual([
      ['tool', true],
      ['tool', true],
    ]);
    expect(items[0]?.text).toBe('⚠ boom');
    expect(items[1]?.text).toHaveLength(2 + 90);
  });

  it('assistant text, tool_use summary, thinking ignored', () => {
    expect(
      texts(
        asst([
          { type: 'thinking', thinking: 'hmm' },
          { type: 'text', text: '  답변  ' },
          { type: 'text', text: '   ' },
          { type: 'tool_use', name: 'Edit', input: { file_path: 'D:\\a\\b.ts' } },
          { type: 'tool_use', name: 'Bash', input: { command: 'pnpm test' } },
          { type: 'tool_use', name: 'Grep', input: { pattern: 'foo' } },
          { type: 'tool_use', name: 'WebFetch', input: { url: 'https://x.dev' } },
          { type: 'tool_use', name: 'WebSearch', input: { query: 'q' } },
          { type: 'tool_use', name: 'Agent', input: { description: 'scan', prompt: 'long' } },
          { type: 'tool_use', name: 'TodoWrite', input: { todos: [] } },
        ]),
      ),
    ).toEqual([
      ['assistant', '답변', false],
      ['tool', 'Edit: b.ts', false],
      ['tool', 'Bash: pnpm test', false],
      ['tool', 'Grep: foo', false],
      ['tool', 'WebFetch: https://x.dev', false],
      ['tool', 'WebSearch: q', false],
      ['tool', 'Agent: scan', false],
      ['tool', 'TodoWrite', false],
    ]);
  });

  it('clips tool summaries at 90 chars', () => {
    const [item] = parseEntry(asst([{ type: 'tool_use', name: 'Bash', input: { command: 'x'.repeat(200) } }]));
    expect(item?.text).toHaveLength(90);
    expect(item?.text.endsWith('…')).toBe(true);
  });

  it('keeps the timestamp', () => {
    expect(parseEntry(user('hi', { timestamp: '2026-01-01T00:00:00Z' }))[0]?.ts).toBe(
      Date.parse('2026-01-01T00:00:00Z'),
    );
  });
});

describe('files', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pet-tr-'));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });
  const line = (o: object) => `${JSON.stringify(o)}\n`;

  it('readTail: whole small file', () => {
    const f = join(dir, 'a.jsonl');
    writeFileSync(f, line(user('q1')) + line(asst([{ type: 'text', text: 'a1' }])));
    const r = readTail(f);
    expect(r.items.map((i) => i.text)).toEqual(['q1', 'a1']);
    expect(r.truncated).toBe(false);
  });

  it('readTail: reads only the last 800KB and drops the cut first line', () => {
    const f = join(dir, 'big.jsonl');
    const filler = line(user('x'.repeat(1000)));
    const n = Math.ceil(TAIL_BYTES / filler.length) + 5;
    writeFileSync(f, line(user('FIRST')) + filler.repeat(n) + line(user('LAST')));
    const r = readTail(f);
    expect(r.truncated).toBe(true);
    expect(r.items.some((i) => i.text === 'FIRST')).toBe(false);
    expect(r.items.at(-1)?.text).toBe('LAST');
    expect(r.items.length).toBeLessThanOrEqual(300);
  });

  it('readTail: keeps the last 300 items', () => {
    const f = join(dir, 'many.jsonl');
    writeFileSync(f, Array.from({ length: 350 }, (_, i) => line(user(`m${i}`))).join(''));
    const r = readTail(f);
    expect(r.items).toHaveLength(300);
    expect(r.items[0]?.text).toBe('m50');
    expect(r.truncated).toBe(true);
  });

  it('reader: only new lines, waits for a half-written last line', () => {
    const f = join(dir, 'f.jsonl');
    writeFileSync(f, line(user('old')));
    const read = createReader(f, readTail(f).pos);
    expect(read()).toEqual({ items: [], reset: false });
    const next = JSON.stringify(user('new'));
    appendFileSync(f, next.slice(0, 10));
    expect(read().items).toEqual([]);
    appendFileSync(f, `${next.slice(10)}\n`);
    expect(read().items.map((i) => i.text)).toEqual(['new']);
  });

  it('a line cut inside a Korean letter is neither broken nor lost', () => {
    const f = join(dir, 'f.jsonl');
    const bytes = Buffer.from(line(user('가나다')));
    const cut = bytes.indexOf(Buffer.from('나')) + 1;
    writeFileSync(f, bytes.subarray(0, cut));
    const read = createReader(f, readTail(f).pos); // opened while the line was half written
    expect(read().items).toEqual([]);
    appendFileSync(f, bytes.subarray(cut));
    expect(read().items.map((i) => i.text)).toEqual(['가나다']);
  });

  it('reader: file shrank → reset and start over', () => {
    const f = join(dir, 'f.jsonl');
    writeFileSync(f, line(user('one')) + line(user('two')));
    const read = createReader(f, readTail(f).pos);
    writeFileSync(f, line(user('x')));
    expect(read()).toEqual({ items: [], reset: true });
    appendFileSync(f, line(user('y')));
    expect(read().items.map((i) => i.text)).toEqual(['x', 'y']);
  });

  it('reader: missing file is not an error', () => {
    expect(createReader(join(dir, 'gone.jsonl'), 0)()).toEqual({ items: [], reset: false });
  });

  describe('listSessions', () => {
    beforeEach(() => {
      vi.stubEnv('CLAUDE_CONFIG_DIR', join(dir, 'claude'));
      vi.stubEnv('BIG_STAR_PET_HOME', join(dir, 'pet'));
      mkdirSync(join(dir, 'pet'), { recursive: true });
    });

    const convo = (folder: string, id: string, cwd: string | null, mtime: number) => {
      const p = join(dir, 'claude', 'projects', folder);
      mkdirSync(p, { recursive: true });
      const f = join(p, `${id}.jsonl`);
      writeFileSync(f, line({ type: 'summary' }) + line(cwd ? user('hi', { cwd }) : user('hi')));
      utimesSync(f, mtime / 1000, mtime / 1000);
      return f;
    };

    it('scans projects (newest first), project name from cwd or folder', () => {
      convo('D--dev-game', 'aaa', 'D:\\dev\\game', 1_000_000);
      convo('weird-folder', 'bbb', null, 2_000_000);
      const s = listSessions();
      expect(s.map((x) => [x.id, x.project, x.cwd])).toEqual([
        ['bbb', 'weird-folder', ''],
        ['aaa', 'game', 'D:\\dev\\game'],
      ]);
    });

    it('keeps only the 12 most recent files from the scan', () => {
      for (let i = 0; i < 15; i++) convo('p', `s${i}`, '/w/p', 1_000_000 + i * 1000);
      const ids = listSessions().map((x) => x.id);
      expect(ids).toHaveLength(12);
      expect(ids[0]).toBe('s14');
      expect(ids).not.toContain('s2');
    });

    it('merges sessions.json (ts = max of both and mtime, ended kept)', () => {
      const f = convo('p', 'ccc', '/w/p', 1_000_000);
      writeFileSync(
        join(dir, 'pet', 'sessions.json'),
        JSON.stringify({ ccc: { transcript: f, project: 'p', cwd: '/w/p', ts: 5_000_000, ended: true } }),
      );
      const [s] = listSessions();
      expect(s).toMatchObject({ id: 'ccc', ts: 5_000_000, ended: true, cwd: '/w/p' });
    });

    it('drops pet-made sessions and missing files', () => {
      convo('p', 'mine', '/w/p', 1_000_000);
      convo('p', 'theirs', '/w/p', 2_000_000);
      writeFileSync(join(dir, 'pet', 'pet-sessions.json'), JSON.stringify(['mine']));
      writeFileSync(
        join(dir, 'pet', 'sessions.json'),
        JSON.stringify({
          gone: { transcript: join(dir, 'nope.jsonl'), project: 'x', cwd: '', ts: 9e12, ended: false },
        }),
      );
      expect(listSessions().map((x) => x.id)).toEqual(['theirs']);
    });

    it('rememberSession keeps the last 200 ids', () => {
      for (let i = 0; i < 205; i++) rememberSession(`id${i}`, paths.petSessions());
      const ids = sessionIds(paths.petSessions());
      expect(ids.size).toBe(200);
      expect(ids.has('id0')).toBe(false);
      expect(ids.has('id204')).toBe(true);
    });
  });
});
