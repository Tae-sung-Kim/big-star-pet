import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { fileDiff, listChanges } from '../../src/main/changes';
import { commit, gitProblem, push } from '../../src/main/commit';

let dir: string;
const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir });
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pet-git-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('lists changed, deleted and new files (Korean names, spaces, from a subfolder) with their diffs', async () => {
  git('init', '-q');
  mkdirSync(join(dir, 'sub'));
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  writeFileSync(join(dir, 'gone.txt'), 'x\n');
  git('add', '.');
  const before = await listChanges(dir); // no commit yet
  expect(before.files.map((f) => f.kind)).toEqual(['new', 'new']);
  git('commit', '-qm', 'init');
  expect(await listChanges(dir)).toMatchObject({ files: [], more: 0 });

  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\n');
  rmSync(join(dir, 'gone.txt'));
  writeFileSync(join(dir, 'sub', '새 파일.txt'), '안녕\n');
  const { files } = await listChanges(join(dir, 'sub'));
  expect(files).toEqual([
    { path: 'a.txt', kind: 'changed', untracked: false, added: 1, deleted: 0 },
    { path: 'gone.txt', kind: 'deleted', untracked: false, added: 0, deleted: 1 },
    { path: 'sub/새 파일.txt', kind: 'new', untracked: true, added: 0, deleted: 0 },
  ]);
  expect(await fileDiff(dir, 'a.txt')).toContain('+two');
  expect(await fileDiff(dir, 'sub/새 파일.txt')).toContain('+안녕');
  expect(await fileDiff(dir, '../secret.txt')).toBe('');
}, 20_000);

it('explains a folder without git, or one that is gone', async () => {
  expect((await listChanges(dir)).error).toContain('git');
  expect((await listChanges(join(dir, 'nope'))).error).toContain('찾지 못했어요');
});

it('commits only the chosen files, then pushes to the same branch name; a newer remote is never overwritten', async () => {
  const remote = join(dir, 'remote.git');
  const work = join(dir, 'work');
  mkdirSync(work);
  const at = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  at(dir, 'init', '-q', '--bare', remote);
  at(work, 'init', '-q', '-b', 'main');
  at(work, 'config', 'user.name', 't');
  at(work, 'config', 'user.email', 't@t');
  at(work, 'remote', 'add', 'origin', remote);
  writeFileSync(join(work, 'old.txt'), '1\n');
  writeFileSync(join(work, '새 파일.txt'), '안녕\n');
  writeFileSync(join(work, 'left.txt'), 'x\n');

  expect((await commit(work, ['../remote.git'], 'x')).ok).toBe(false);
  expect(await commit(work, ['old.txt', '새 파일.txt'], '첫 커밋 "따옴표"')).toEqual({ ok: true });
  expect(at(work, 'log', '-1', '--format=%s')).toBe('첫 커밋 "따옴표"');
  at(work, 'add', 'left.txt'); // staged by the user, not chosen: must stay out
  rmSync(join(work, 'old.txt'));
  expect(await commit(work, ['old.txt'], '삭제')).toEqual({ ok: true });
  const c = await listChanges(work);
  expect(c.files.map((f) => f.path)).toEqual(['left.txt']);
  expect(c.push).toMatchObject({ remote: 'origin', branch: 'main', commits: 2 });

  at(work, 'reset', '-q');
  at(work, 'commit', '-q', '--allow-empty', '-m', 'made while the user was being asked');
  expect(c.push && (await push(work, c.push))).toEqual({ ok: true });
  expect(at(remote, 'rev-parse', 'main')).toBe(at(work, 'rev-parse', 'HEAD~1')); // only what was shown
  expect(at(work, 'rev-parse', '--abbrev-ref', '@{u}')).toBe('origin/main');
  const rest = (await listChanges(work)).push;
  expect(rest?.commits).toBe(1);
  expect(rest && (await push(work, rest))).toEqual({ ok: true });
  expect((await listChanges(work)).push).toBeUndefined();

  at(dir, 'clone', '-q', '-b', 'main', remote, 'other');
  const other = join(dir, 'other');
  at(other, '-c', 'user.name=o', '-c', 'user.email=o@o', 'commit', '-q', '--allow-empty', '-m', 'theirs');
  at(other, 'push', '-q');
  expect((await commit(work, ['left.txt'], 'mine')).ok).toBe(true);
  const mine = (await listChanges(work)).push;
  const r = mine && (await push(work, mine));
  expect(r?.ok ? '' : r?.error).toContain('먼저 올린 내용');
  expect(at(remote, 'log', '-1', '--format=%s', 'main')).toBe('theirs');
}, 30_000);

it('refuses conflicts, leaves new files new after a failed commit, and says when git cannot read the folder', async () => {
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@t');
  const file = join(dir, 'f.txt');
  writeFileSync(file, '1\n');
  git('add', '.');
  git('commit', '-qm', 'a');
  writeFileSync(file, 'mine\n');
  git('stash');
  writeFileSync(file, 'theirs\n');
  git('commit', '-qam', 'b');
  expect(() => execFileSync('git', ['stash', 'pop'], { cwd: dir, stdio: 'pipe' })).toThrow();
  const r = await commit(dir, ['f.txt'], 'x');
  expect(r.ok ? '' : r.error).toContain('충돌');
  git('checkout', '-q', '--theirs', 'f.txt');
  git('add', 'f.txt');
  expect(await commit(dir, ['f.txt'], 'solved')).toEqual({ ok: true });

  writeFileSync(join(dir, '.git', 'hooks', 'pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  writeFileSync(join(dir, 'new.txt'), 'n\n');
  expect((await commit(dir, ['new.txt'], 'x')).ok).toBe(false);
  expect(git('status', '--short').toString()).toBe('?? new.txt\n');

  writeFileSync(join(dir, '.git', 'index'), 'broken');
  expect((await listChanges(dir)).error).toContain('읽지 못했어요');
}, 30_000);

it('gitProblem explains login and identity errors', () => {
  expect(gitProblem('fatal: could not read Username for https://github.com: terminal prompts disabled')).toContain(
    '로그인',
  );
  expect(gitProblem('*** Please tell me who you are.')).toContain('이메일');
  expect(gitProblem('! [remote rejected] main -> main (protected branch hook declined)')).toContain('막혀');
  expect(gitProblem('weird')).toBe('weird');
});
