import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AskSessions, ask, buildAsk, parseAskOutput, windowsCommand } from '../../src/main/ask';

const ENV = { home: '/home/me', exists: () => true, newId: 'new-1' };
const EMPTY: AskSessions = { code: null, base: null, baseTs: null };
const BASE = { id: 'term-1', cwd: '/work/game', ts: 100 };

describe('buildAsk', () => {
  it('fork, first question: --resume <terminal> --fork-session in its cwd', () => {
    const r = buildAsk({ base: BASE }, EMPTY, ENV);
    expect(r.args).toEqual([
      '-p',
      '--output-format',
      'json',
      '--resume',
      'term-1',
      '--fork-session',
      '--session-id',
      'new-1',
    ]);
    expect(r.cwd).toBe('/work/game');
    expect(r.sessions).toEqual({ code: null, base: 'term-1', baseTs: 100 });
  });

  it('fork, follow-up resumes the forked session', () => {
    const r = buildAsk({ base: BASE }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args).toEqual(['-p', '--output-format', 'json', '--resume', 'fork-9']);
  });

  it('terminal conversation moved on (newer ts): forks again from the latest', () => {
    const r = buildAsk({ base: { ...BASE, ts: 200 } }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args.slice(3, 6)).toEqual(['--resume', 'term-1', '--fork-session']);
    expect(r.sessions).toEqual({ code: null, base: 'term-1', baseTs: 200 });
  });

  it('switching terminal conversations forks again', () => {
    const r = buildAsk(
      { base: { id: 'term-2', cwd: '/w2', ts: 100 } },
      { code: 'fork-9', base: 'term-1', baseTs: 100 },
      ENV,
    );
    expect(r.args.slice(3, 6)).toEqual(['--resume', 'term-2', '--fork-session']);
    expect(r.sessions.code).toBeNull();
  });

  it('falls back to home when the terminal cwd is gone', () => {
    const r = buildAsk({ base: BASE }, EMPTY, { ...ENV, exists: () => false });
    expect(r.cwd).toBe('/home/me');
  });

  it('no conversation: new chat in home; leaving a fork starts over', () => {
    expect(buildAsk({ base: null }, EMPTY, ENV)).toEqual({
      args: ['-p', '--output-format', 'json', '--session-id', 'new-1'],
      cwd: '/home/me',
      sessions: EMPTY,
    });
    const r = buildAsk({ base: null }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args).toEqual(['-p', '--output-format', 'json', '--session-id', 'new-1']);
    expect(r.sessions).toEqual(EMPTY);
    const own = buildAsk({ base: null }, { ...EMPTY, code: 'mine-1' }, ENV);
    expect(own.args.slice(-2)).toEqual(['--resume', 'mine-1']);
  });

  it('ignores session ids that are not ^[\\w-]+$', () => {
    for (const bad of ['a b', 'x;rm -rf /', '"q"', '$(id)', '']) {
      expect(buildAsk({ base: null }, { ...EMPTY, code: bad }, ENV).args).not.toContain('--resume');
      expect(buildAsk({ base: { id: bad, cwd: '/w', ts: 1 } }, EMPTY, ENV).args).not.toContain('--resume');
    }
  });

  it('never puts the question on the command line (it only gets fixed strings)', () => {
    // buildAsk has no question parameter at all; the question goes to stdin.
    expect(buildAsk.length).toBe(3);
  });
});

describe('windowsCommand', () => {
  it('quotes args with spaces and strips double quotes', () => {
    expect(windowsCommand(['-p', '--append-system-prompt', 'say "hi" there'])).toBe(
      'claude -p --append-system-prompt "say hi there"',
    );
  });
});

describe('parseAskOutput', () => {
  it('normal result', () => {
    const out = `noise\n${JSON.stringify({ result: ' 답 ', session_id: 's-1', total_cost_usd: 0.0123, is_error: false })}\n`;
    expect(parseAskOutput(out, '', 0)).toEqual({
      result: { ok: true, text: '답', cost: 0.0123 },
      sessionId: 's-1',
    });
  });

  it('is_error result', () => {
    const out = JSON.stringify({ result: 'rate limited', session_id: 's-2', is_error: true });
    expect(parseAskOutput(out, '', 1)).toEqual({ result: { ok: false, error: 'rate limited' }, sessionId: 's-2' });
    expect(parseAskOutput(JSON.stringify({ is_error: true, subtype: 'error_max_turns' }), '', 1).result.error).toBe(
      'error_max_turns',
    );
  });

  it('not JSON but exit 0 → the text is the answer', () => {
    expect(parseAskOutput('plain answer\n', '', 0)).toEqual({ result: { ok: true, text: 'plain answer' } });
  });

  it('not JSON and failed → error text', () => {
    expect(parseAskOutput('', 'something broke', 2).result).toEqual({ ok: false, error: 'something broke' });
    expect(parseAskOutput('', '', 3).result).toEqual({ ok: false, error: '종료 코드 3' });
  });

  it('command not found (Windows / macOS)', () => {
    for (const msg of [
      "'claude' is not recognized as an internal or external command",
      'zsh: command not found: claude',
    ]) {
      expect(parseAskOutput('', msg, 1).result.error).toBe(
        '"claude" 명령을 찾지 못했어요. 터미널에서 claude 가 실행되는지 확인해 주세요.',
      );
    }
  });
});

describe('ask (real process, stand-in claude)', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pet-ask-'));
    vi.stubEnv('BIG_STAR_PET_HOME', dir);
    vi.stubEnv('CLAUDE_CONFIG_DIR', dir);
    vi.stubEnv('PATH', process.platform === 'win32' ? join(process.env.SystemRoot ?? '', 'System32') : '/usr/bin:/bin');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it('claude is not installed → our own message, whatever language the shell speaks', async () => {
    const r = await ask('hi', null);
    expect(r.error).toContain('명령을 찾지 못했어요');
  });

  it('long Korean answers survive chunk borders; the new conversation is hidden even without an answer id', async () => {
    const js = join(dir, 'fake.cjs');
    writeFileSync(js, "process.stdout.write(JSON.stringify({ result: 'x' + '가'.repeat(100000) }));");
    writeFileSync(join(dir, 'claude.cmd'), `@"${process.execPath}" "${js}"\r\n`);
    writeFileSync(join(dir, 'claude'), `#!/bin/sh\nexec "${process.execPath}" "${js}"\n`);
    chmodSync(join(dir, 'claude'), 0o755);
    vi.stubEnv('PATH', `${dir}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}`);
    const r = await ask('hi', null);
    expect(r.text === `x${'가'.repeat(100000)}`).toBe(true);
    expect(JSON.parse(readFileSync(join(dir, 'pet-sessions.json'), 'utf8'))).toHaveLength(1);
  });
});
