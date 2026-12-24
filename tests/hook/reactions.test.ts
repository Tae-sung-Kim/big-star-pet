import { describe, expect, it } from 'vitest';
import { reactionFor, toolFailed } from '../../src/hook/reactions';

const pre = (command: string, tool = 'Bash') => reactionFor('PreToolUse', tool, { command }, undefined);
const post = (command: string, resp: unknown, tool = 'Bash') => reactionFor('PostToolUse', tool, { command }, resp);

describe('toolFailed', () => {
  it('detects failure shapes', () => {
    expect(toolFailed({ is_error: true })).toBe(true);
    expect(toolFailed({ success: false })).toBe(true);
    expect(toolFailed({ error: 'boom' })).toBe(true);
    expect(toolFailed({ error: '' })).toBe(false);
    expect(toolFailed({ error: null })).toBe(false);
    expect(toolFailed({ stdout: 'ok' })).toBe(false);
    expect(toolFailed('error text')).toBe(false);
    expect(toolFailed(undefined)).toBe(false);
  });
});

describe('PreToolUse reactions', () => {
  it.each(['rm -rf node_modules', 'rm -fr out', 'rm -Rf x', 'rm -rfv x', 'cd a && rm -fR b'])('scream: %s', (cmd) => {
    expect(pre(cmd)).toEqual({ reaction: 'scream', message: '으악!! rm -rf 라니요!!' });
  });
  it('scream for PowerShell Remove-Item -Recurse', () => {
    expect(pre('Remove-Item .\\out -Recurse -Force', 'PowerShell')?.reaction).toBe('scream');
  });
  it.each(['git push --force', 'git push -f origin main', 'git push --force-with-lease'])('faint: %s', (cmd) => {
    expect(pre(cmd)).toEqual({ reaction: 'faint', message: '강제 푸시…?! (기절)' });
  });
  it.each(['rm -r x', 'rm file', 'git push', 'ls -la'])('none: %s', (cmd) => {
    expect(pre(cmd)).toBeNull();
  });
  it('ignores non-shell tools', () => {
    expect(reactionFor('PreToolUse', 'Write', { command: 'rm -rf /' }, undefined)).toBeNull();
  });
});

describe('PostToolUse reactions', () => {
  it('vitest pass → cheer', () => {
    expect(post('pnpm exec vitest run', { stdout: 'Tests  12 passed (12)' })).toEqual({
      reaction: 'cheer',
      message: '테스트 통과! 만세!',
    });
  });
  it('vitest fail → despair', () => {
    expect(post('npx vitest run', { stdout: 'Tests  2 failed | 10 passed' })).toEqual({
      reaction: 'despair',
      message: '테스트 실패… 좌절 중',
    });
  });
  it('pnpm test pass / tool error → despair', () => {
    expect(post('pnpm test', { stdout: 'all good' })?.reaction).toBe('cheer');
    expect(post('pnpm run test', { stdout: 'ok' })?.reaction).toBe('cheer');
    expect(post('pnpm test', { is_error: true })?.reaction).toBe('despair');
    expect(post('npm test', { stderr: 'npm ERR! code 1' })?.reaction).toBe('despair');
  });
  it('running a test file cheers, only touching one does not', () => {
    expect(post('node src/test/x.js', { stdout: 'ok' })?.reaction).toBe('cheer');
    for (const c of ['cat tests/a.test.ts', 'git add src/test/x.js', 'ls test/foo.ts']) {
      expect(post(c, { stdout: 'ok' })).toBeNull();
    }
  });
  it('git commit success → confetti', () => {
    expect(post('git commit -m "x"', { stdout: '[main abc] x\n 1 file changed' })).toEqual({
      reaction: 'confetti',
      message: '커밋 완료! 축하해요 🎉',
    });
  });
  it('git commit with nothing to commit → none', () => {
    expect(post('git commit -m "x"', { stdout: 'nothing to commit, working tree clean' })).toBeNull();
  });
  it('git commit whose message talks about errors → confetti', () => {
    expect(post('git commit -m x', { stdout: '[main abc] Fix 3 errors in parser' })?.reaction).toBe('confetti');
  });
  it('git push success → rocket, failure → none', () => {
    expect(post('git push origin main', { stdout: 'main -> main' })).toEqual({
      reaction: 'rocket',
      message: '푸시 완료! 슝~',
    });
    expect(post('git push', { is_error: true })).toBeNull();
  });
  it('plain commands → none', () => {
    expect(post('ls -la', { stdout: 'x' })).toBeNull();
    expect(post('git status', { stdout: 'x' })).toBeNull();
  });
  it('accepts a string response', () => {
    expect(post('pnpm test', 'FAIL tests/a.test.ts')?.reaction).toBe('despair');
  });
});
