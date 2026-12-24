// What changed in a conversation's folder since the last commit (SPEC 5-10). Read-only git.
import { execFile } from 'node:child_process';
import type { ChangedFile, Changes } from '@shared/types';

const MAX_FILES = 200;
const MAX_DIFF = 200_000;
/** Compared with when there is no commit yet. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** Never runs programs a repository's own config asks for, takes no locks Claude could trip over. */
function git(cwd: string, args: string[]): Promise<{ code: number; out: string }> {
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0' };
  const all = ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args];
  return new Promise((resolve, reject) => {
    execFile('git', all, { cwd, env, windowsHide: true, timeout: 15_000, maxBuffer: 20_000_000 }, (e, out) => {
      if (e && typeof e.code !== 'number') reject(e);
      else resolve({ code: Number(e?.code ?? 0), out });
    });
  });
}

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames'];

async function repo(cwd: string): Promise<{ root: string; base: string } | null> {
  const top = await git(cwd, ['rev-parse', '--show-toplevel']);
  if (top.code !== 0) return null;
  const root = top.out.trim();
  const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD']);
  return { root, base: head.code === 0 ? 'HEAD' : EMPTY_TREE };
}

/** Pure. `status --porcelain -z` + `diff --numstat -z` → files. */
export function parseChanges(status: string, numstat: string): ChangedFile[] {
  const counts = new Map<string, [number, number]>();
  for (const l of numstat.split('\0')) {
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]+)$/.exec(l);
    if (m) counts.set(m[3] ?? '', [Number(m[1]) || 0, Number(m[2]) || 0]); // "-" = binary
  }
  return status
    .split('\0')
    .filter((l) => l.length > 3)
    .map((l) => {
      const code = l.slice(0, 2);
      const path = l.slice(3);
      const [added, deleted] = counts.get(path) ?? [0, 0];
      const kind = code === '??' ? 'new' : code.includes('D') ? 'deleted' : code.includes('A') ? 'new' : 'changed';
      return { path, kind, untracked: code === '??', added, deleted };
    });
}

export async function listChanges(cwd: string): Promise<Changes> {
  try {
    const r = await repo(cwd);
    if (!r) return { files: [], more: 0, error: 'git을 쓰는 폴더가 아니라서 변경 내용을 볼 수 없어요' };
    const [status, numstat] = await Promise.all([
      git(r.root, ['status', '--porcelain', '-z', '-uall', '--no-renames']),
      git(r.root, [...DIFF, '--numstat', '-z', r.base]),
    ]);
    const files = parseChanges(status.out, numstat.out);
    return { files: files.slice(0, MAX_FILES), more: Math.max(0, files.length - MAX_FILES) };
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
    return { files: [], more: 0, error: missing ? 'git이나 폴더를 찾지 못했어요' : '변경 내용을 읽지 못했어요' };
  }
}

/** Only for files in the current list, so `path` can't point anywhere else. */
export async function fileDiff(cwd: string, path: string): Promise<string> {
  try {
    const r = await repo(cwd);
    const file = (await listChanges(cwd)).files.find((f) => f.path === path);
    if (!r || !file) return '';
    const args = file.untracked ? ['--no-index', '--', '/dev/null', path] : [r.base, '--', path];
    const { out } = await git(r.root, [...DIFF, ...args]);
    return out.length > MAX_DIFF ? `${out.slice(0, MAX_DIFF)}\n… (너무 길어서 여기까지만 보여 드려요)` : out;
  } catch {
    return '';
  }
}
