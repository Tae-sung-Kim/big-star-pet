import { describe, expect, it } from 'vitest';
import { type AskSessions, buildAsk, parseAskOutput, windowsCommand } from '../../src/main/ask';

const ENV = { home: '/home/me', exists: () => true };
const EMPTY: AskSessions = { code: null, base: null, baseTs: null };
const BASE = { id: 'term-1', cwd: '/work/game', ts: 100 };

describe('buildAsk', () => {
  it('fork, first question: --resume <terminal> --fork-session in its cwd', () => {
    const r = buildAsk({ base: BASE }, EMPTY, ENV);
    expect(r.args).toEqual(['-p', '--output-format', 'json', '--resume', 'term-1', '--fork-session']);
    expect(r.cwd).toBe('/work/game');
    expect(r.sessions).toEqual({ code: null, base: 'term-1', baseTs: 100 });
  });

  it('fork, follow-up resumes the forked session', () => {
    const r = buildAsk({ base: BASE }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args).toEqual(['-p', '--output-format', 'json', '--resume', 'fork-9']);
  });

  it('terminal conversation moved on (newer ts): forks again from the latest', () => {
    const r = buildAsk({ base: { ...BASE, ts: 200 } }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args.slice(-3)).toEqual(['--resume', 'term-1', '--fork-session']);
    expect(r.sessions).toEqual({ code: null, base: 'term-1', baseTs: 200 });
  });

  it('switching terminal conversations forks again', () => {
    const r = buildAsk(
      { base: { id: 'term-2', cwd: '/w2', ts: 100 } },
      { code: 'fork-9', base: 'term-1', baseTs: 100 },
      ENV,
    );
    expect(r.args.slice(-3)).toEqual(['--resume', 'term-2', '--fork-session']);
    expect(r.sessions.code).toBeNull();
  });

  it('falls back to home when the terminal cwd is gone', () => {
    const r = buildAsk({ base: BASE }, EMPTY, { ...ENV, exists: () => false });
    expect(r.cwd).toBe('/home/me');
  });

  it('no conversation: new chat in home; leaving a fork starts over', () => {
    expect(buildAsk({ base: null }, EMPTY, ENV)).toEqual({
      args: ['-p', '--output-format', 'json'],
      cwd: '/home/me',
      sessions: EMPTY,
    });
    const r = buildAsk({ base: null }, { code: 'fork-9', base: 'term-1', baseTs: 100 }, ENV);
    expect(r.args).toEqual(['-p', '--output-format', 'json']);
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

  it('command not found (Windows / macOS / Korean Windows)', () => {
    for (const msg of [
      "'claude' is not recognized as an internal or external command",
      'zsh: command not found: claude',
      "'claude'은(는) 내부 또는 외부 명령, 실행할 수 있는 프로그램, 또는 배치 파일이 아닙니다. 찾을 수 없",
    ]) {
      expect(parseAskOutput('', msg, 1).result.error).toBe(
        '"claude" 명령을 찾지 못했어요. 터미널에서 claude 가 실행되는지 확인해 주세요.',
      );
    }
  });
});
