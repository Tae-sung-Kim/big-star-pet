import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { fileDiff, listChanges } from '../../src/main/changes';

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
  expect(await listChanges(dir)).toEqual({ files: [], more: 0 });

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
