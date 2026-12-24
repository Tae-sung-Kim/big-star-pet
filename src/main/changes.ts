// What changed in a conversation's folder since the last commit, and what isn't pushed yet (SPEC 5-10). Only reads.
import { execFile } from 'node:child_process';
import type { ChangedFile, Changes, PushTarget } from '@shared/types';

const MAX_FILES = 200;
const MAX_DIFF = 200_000;
/** Compared with when there is no commit yet. */
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';

/** Never runs programs a repository's own config asks for, takes no locks Claude could trip over. */
export function git(
  cwd: string,
  args: string[],
  opts: { input?: string; timeout?: number } = {},
): Promise<{ code: number; out: string; err: string }> {
  // no question can be answered here (a login window still can); messages in English so we can recognize them
  const env = { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C.UTF-8', LANGUAGE: 'en' };
  const all = ['--literal-pathspecs', '-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', ...args];
  const o = { cwd, env, windowsHide: true, timeout: opts.timeout ?? 15_000, maxBuffer: 20_000_000 };
  return new Promise((resolve, reject) => {
    const p = execFile('git', all, o, (e, out, err) => {
      if (e && typeof e.code !== 'number') reject(e);
      else resolve({ code: Number(e?.code ?? 0), out, err });
    });
    p.stdin?.on('error', () => {}); // git may exit before reading it
    p.stdin?.end(opts.input ?? '');
  });
}

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames'];

export async function repo(cwd: string): Promise<{ root: string; base: string } | null> {
  const top = await git(cwd, ['rev-parse', '--show-toplevel']);
  if (top.code !== 0) return null;
  const root = top.out.trim();
  const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD']);
  return { root, base: head.code === 0 ? 'HEAD' : EMPTY_TREE };
}

/** The branch's own remote, or origin, or the only one. The branch keeps its name there. */
async function pushTarget(root: string): Promise<PushTarget | undefined> {
  const [head, list] = await Promise.all([git(root, ['symbolic-ref', '--short', '-q', 'HEAD']), git(root, ['remote'])]);
  const branch = head.out.trim();
  const remotes = list.out.split(/\r?\n/).filter(Boolean);
  if (!branch || !remotes.length) return undefined;
  const own = (await git(root, ['config', `branch.${branch}.remote`])).out.trim();
  const remote = [own, 'origin'].find((r) => remotes.includes(r)) ?? remotes[0] ?? '';
  const there = `refs/remotes/${remote}/${branch}`;
  const known = (await git(root, ['rev-parse', '--verify', '-q', there])).code === 0;
  const range = known ? [`${there}..HEAD`] : ['HEAD', '--not', `--remotes=${remote}`];
  const commits = Number((await git(root, ['rev-list', '--count', ...range])).out) || 0;
  if (!commits) return undefined;
  const url = (await git(root, ['remote', 'get-url', '--push', remote])).out.trim().replace(/\/\/[^/@]*@/, '//');
  return { remote, url, branch, commits };
}

/** Files that often hold passwords or keys: only committed when ticked by hand. */
const SECRET =
  /(^|\/)(\.env(\.(?!example|sample|template)[^/]*)?|id_(rsa|ed25519|ecdsa)|[^/]*\.(pem|key|p12|pfx)|credentials[^/]*\.json)$/i;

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
      const file: ChangedFile = { path, kind, untracked: code === '??', added, deleted };
      return SECRET.test(path) ? { ...file, secret: true } : file;
    });
}

export async function listChanges(cwd: string): Promise<Changes> {
  try {
    const r = await repo(cwd);
    if (!r) return { files: [], more: 0, error: 'git을 쓰는 폴더가 아니라서 변경 내용을 볼 수 없어요' };
    const [status, numstat, push] = await Promise.all([
      git(r.root, ['status', '--porcelain', '-z', '-uall', '--no-renames']),
      git(r.root, [...DIFF, '--numstat', '-z', r.base]),
      pushTarget(r.root),
    ]);
    const files = parseChanges(status.out, numstat.out);
    return { files: files.slice(0, MAX_FILES), more: Math.max(0, files.length - MAX_FILES), push };
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
    return { files: [], more: 0, error: missing ? 'git이나 폴더를 찾지 못했어요' : '변경 내용을 읽지 못했어요' };
  }
}

export async function diffOf(root: string, base: string, f: ChangedFile): Promise<string> {
  const args = f.untracked ? ['--no-index', '--', '/dev/null', f.path] : [base, '--', f.path];
  return (await git(root, [...DIFF, ...args])).out;
}

/** Only for files in the current list, so `path` can't point anywhere else. */
export async function fileDiff(cwd: string, path: string): Promise<string> {
  try {
    const r = await repo(cwd);
    const file = (await listChanges(cwd)).files.find((f) => f.path === path);
    if (!r || !file) return '';
    const out = await diffOf(r.root, r.base, file);
    return out.length > MAX_DIFF ? `${out.slice(0, MAX_DIFF)}\n… (너무 길어서 여기까지만 보여 드려요)` : out;
  } catch {
    return '';
  }
}
