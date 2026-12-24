// Permission request → plain Korean: what it does and how careful to be (SPEC 4-12). Pure.
// Only commands known to be harmless may be called "read only"; anything unclear is 'unknown' and shows the original.
import { SECRET } from '@shared/secret';
import type { Explain, ExplainLevel } from '@shared/types';
import { base, shorten } from './messages';

const LEVELS: ExplainLevel[] = ['read', 'change', 'run', 'net', 'unknown', 'secret', 'danger'];
const DANGER = [
  /\b(rm|rmdir|shred|mkfs\S*|sudo|Remove-Item|taskkill|Stop-Process|shutdown)\b/i,
  /\b(curl|wget)\b[^;\n]*\|\s*\w*sh\b/i,
  // work that was never committed is gone for good
  /\breset\s+--hard|\bgit\s+clean\b|\bstash\s+(drop|clear)\b/i,
  /\bgit\b[^\n;&|]*\scheckout\b[^\n;&|]*\s(--|\.|-f|--force)(\s|$)/i,
  /\bgit\b[^\n;&|]*\srestore\b(?![^\n;&|]*--staged)/i,
  // overwrites or deletes what others can see; +branch = force, :branch = delete
  /\bpush\b.*(--force|--delete|--mirror|--prune|\s-[fd]\b)|\bgit\b[^\n;&|]*\spush\b[^\n;&|]*\s["']?[+:]\w/i,
  /\b(npm|pnpm|yarn)\b[^\n;&|]*\sunpublish\b/i,
];

interface Step {
  text: string;
  level: ExplainLevel;
  names?: string[];
}
type Command = { words: string[]; writes: string[]; reads: string[] };

/** null = uses shell features we don't follow (substitution, heredoc, blocks, open quotes). */
export function splitShell(line: string): Command[] | null {
  const out: Command[] = [];
  let cur: Command = { words: [], writes: [], reads: [] };
  let word: string | null = null;
  let into: 'words' | 'writes' | 'reads' = 'words';
  const endWord = () => {
    if (word !== null) cur[into].push(word);
    if (word !== null) into = 'words';
    word = null;
  };
  const endCommand = () => {
    endWord();
    if (cur.words.length || cur.writes.length) out.push(cur);
    cur = { words: [], writes: [], reads: [] };
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i] ?? '';
    const next = line[i + 1] ?? '';
    if (c === '#' && word === null) {
      while (i + 1 < line.length && line[i + 1] !== '\n') i++; // comment
    } else if (c === '$' && (next === "'" || next === '"')) {
      return null; // $'…' has its own escapes
    } else if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end < 0) return null;
      word = (word ?? '') + line.slice(i + 1, end);
      i = end;
    } else if (c === '"') {
      word ??= '';
      for (i++; line[i] !== '"'; i++) {
        if (i >= line.length || line[i] === '`' || (line[i] === '$' && line[i + 1] === '(')) return null;
        if (line[i] === '\\') i++;
        word += line[i] ?? '';
      }
    } else if (c === '\\') {
      if (next !== '\n') word = (word ?? '') + next;
      i++;
    } else if (c === '`' || (c === '$' && next === '(') || '(){}'.includes(c)) return null;
    else if (c === '>' || c === '<') {
      if (next === '(' || (c === '<' && next === '<')) return null;
      if (word !== null && /^(\d|&)$/.test(word)) word = null; // 2> file
      endWord();
      if (next === '>' || next === '|') i++;
      const fd = /^&(\d|-)/.exec(line.slice(i + 1)); // 2>&1
      if (fd) i += fd[0].length;
      else into = c === '>' ? 'writes' : 'reads';
    } else if (c === '&' && next === '>') {
      endWord();
      word = '&';
    } else if (';|&\n'.includes(c)) endCommand();
    else if (/\s/.test(c)) endWord();
    else word = (word ?? '') + c;
  }
  endCommand();
  return out;
}

const files = (args: string[]): string[] => args.filter((a) => !a.startsWith('-') && !/^\d+$/.test(a));
const shortFlag = (args: string[], f: string): boolean => args.some((a) => new RegExp(`^-[a-zA-Z]*${f}`).test(a));
const unknown = (name: string): Step => ({ text: `잘 모르는 명령: ${shorten(name, 30)}`, level: 'unknown' });

/** Only line ranges, printing, deleting from the output and plain replacing; `w` and `e` could write or run. */
const plainSed = (script: string): boolean =>
  /^[\d$,;!~+pdq\s]*$/.test(
    script.replace(/\/(\\.|[^/\\])*\/(?=[,pdq!\s]|$)/g, '').replace(/s([/|#])((?!\1).)*\1((?!\1).)*\1[gpI\d]*/g, ''),
  );

const GIT_READ = ['status', 'log', 'show', 'diff', 'rev-parse', 'rev-list', 'ls-files', 'blame', 'shortlog'];
const GIT: Record<string, Step> = {
  add: { text: '커밋할 파일 고르기', level: 'change' },
  commit: { text: '바뀐 내용 커밋하기 (내 PC에 기록)', level: 'change' },
  checkout: { text: '브랜치나 파일 바꾸기', level: 'change' },
  switch: { text: '브랜치 바꾸기', level: 'change' },
  merge: { text: '브랜치 합치기', level: 'change' },
  stash: { text: '바뀐 내용 잠시 치워 두기', level: 'change' },
  fetch: { text: '원격 저장소 내용 받아오기', level: 'net' },
  pull: { text: '원격 저장소 내용 받아서 합치기', level: 'net' },
  clone: { text: '저장소 내려받기', level: 'net' },
  push: { text: '커밋을 원격 저장소에 올리기', level: 'net' },
};

function gitStep(args: string[]): Step {
  const a = args[0] === '-C' ? args.slice(2) : args;
  const sub = a[0] ?? '';
  if (GIT_READ.includes(sub) && !a.some((x) => /^--(o|ext|textc)/.test(x))) {
    return { text: 'git 기록과 상태 보기', level: 'read' };
  }
  if (sub === 'branch' && a.slice(1).every((x) => /^(-a|-v|-vv|-r|--list|--show-current)$/.test(x))) {
    return { text: '브랜치 목록 보기', level: 'read' };
  }
  return GIT[sub] ?? unknown(`git ${sub}`);
}

function packageStep(tool: string, args: string[]): Step {
  const a = files(args);
  const sub = a[0] ?? '';
  if (['install', 'i', 'ci', 'add'].includes(sub) || (tool === 'yarn' && !sub)) {
    return { text: '필요한 패키지 내려받아 설치하기', level: 'net', names: a.slice(1) };
  }
  if (['view', 'publish', 'login', 'exec', 'dlx', 'x', ''].includes(sub)) return unknown(`${tool} ${sub}`);
  return { text: '프로젝트에 등록된 작업 실행하기', level: 'run', names: [sub === 'run' ? (a[1] ?? '') : sub] };
}

function step(words: string[]): Step | null {
  const [name = '', ...args] = words;
  const f = files(args);
  const names = f.map(base);
  switch (name) {
    case 'cd':
    case 'echo':
    case 'printf':
    case 'true':
    case 'pwd':
      return null; // nothing worth a line
    case 'cat':
    case 'head':
    case 'tail':
      return { text: '파일 내용 보기', level: 'read', names };
    case 'ls':
    case 'du':
    case 'stat':
      return { text: '폴더와 파일 정보 보기', level: 'read', names };
    case 'which':
      return { text: '프로그램 위치 찾기', level: 'read', names };
    case 'wc':
    case 'cut':
    case 'tr':
    case 'cmp':
      return { text: '결과 세거나 정리하기', level: 'read' };
    case 'diff':
      return { text: '파일 비교하기', level: 'read', names };
    case 'sort':
      return args.some((a) => /^-[a-zA-Z]*o|^--(o|co)/.test(a))
        ? unknown(name)
        : { text: '결과 세거나 정리하기', level: 'read' };
    case 'uniq':
      return f.length > 1 ? unknown(name) : { text: '결과 세거나 정리하기', level: 'read' };
    case 'grep':
    case 'rg':
      if (args.some((a) => /^--(pre|hostname-bin)/.test(a))) return unknown(name);
      return { text: '글자 찾기', level: 'read', names: [`"${shorten(f[0] ?? '', 20)}"`] };
    case 'find':
      return args.some((a) => /^-(delete|exec|ok|fprint|fls)/.test(a))
        ? unknown('find (찾은 파일로 다른 일 하기)')
        : { text: '파일 찾기', level: 'read' };
    case 'sed':
      if (shortFlag(args, 'i') || args.some((a) => a.startsWith('--in-place'))) {
        return { text: '파일 내용 바꾸기', level: 'change', names: names.slice(1) };
      }
      if (args.some((a) => a.startsWith('-') && !/^-[nEr]+$/.test(a)) || !plainSed(f[0] ?? '')) return unknown(name);
      return { text: '파일 내용 보기', level: 'read', names: names.slice(1) };
    case 'mkdir':
      return { text: '폴더 만들기', level: 'change', names };
    case 'touch':
      return { text: '파일 만들기', level: 'change', names };
    case 'cp':
      return { text: '파일 복사하기', level: 'change', names };
    case 'mv':
      return { text: '파일 옮기거나 이름 바꾸기', level: 'change', names };
    case 'rm':
    case 'rmdir':
      return { text: '파일 지우기', level: 'danger', names };
    case 'git':
      return gitStep(args);
    case 'npm':
    case 'pnpm':
    case 'yarn':
    case 'bun':
      return packageStep(name, args);
    case 'node':
    case 'python':
    case 'python3':
    case 'tsx':
      return f[0] && args[0] === f[0]
        ? { text: '프로그램 실행하기', level: 'run', names: names.slice(0, 1) }
        : unknown(`${name} (직접 적은 코드)`);
    case 'curl':
    case 'wget':
      return {
        text: '인터넷 주소에 접속하기',
        level: 'net',
        names: args.flatMap((a) => /^https?:\/\/([^/]+)/.exec(a)?.[1] ?? []),
      };
    default:
      return unknown(name);
  }
}

const worst = (levels: ExplainLevel[]): ExplainLevel =>
  LEVELS[Math.max(0, ...levels.map((l) => LEVELS.indexOf(l)))] ?? 'unknown';

function explainShell(command: string, bash: boolean): Pick<Explain, 'level' | 'steps'> {
  const commands = bash ? splitShell(command) : null;
  const steps: Step[] = [];
  for (const c of commands ?? []) {
    const s = c.words.length ? step(c.words) : null;
    if (s) steps.push(s);
    const writes = c.writes.filter((w) => w !== '/dev/null');
    if (writes.length) steps.push({ text: '결과를 파일에 저장하기', level: 'change', names: writes.map(base) });
    if ([...c.words, ...c.reads].some((w) => SECRET.test(w))) {
      steps.push({ text: '비밀번호가 있을 수 있는 파일 다루기', level: 'secret' });
    }
  }
  if (!commands) steps.push({ text: '여러 명령이 섞인 복잡한 명령', level: 'unknown' });
  if (DANGER.some((d) => d.test(command)) && !steps.some((s) => s.level === 'danger')) {
    steps.push({ text: '지우기, 강제로 바꾸기 같은 명령이 들어 있어요', level: 'danger' });
  }
  const merged = new Map<string, Set<string>>();
  for (const s of steps) {
    const names = merged.get(s.text) ?? new Set();
    for (const n of s.names ?? []) if (n) names.add(n);
    merged.set(s.text, names);
  }
  return {
    level: worst(steps.map((s) => s.level)),
    steps: [...merged].map(([text, names]) => {
      const all = [...names];
      const more = all.length > 4 ? ` 외 ${all.length - 4}개` : '';
      return all.length ? `${text}: ${all.slice(0, 4).join(', ')}${more}` : text;
    }),
  };
}

export function explain(tool: string, input: Record<string, unknown> = {}): Explain {
  const s = (k: string): string => (typeof input[k] === 'string' ? (input[k] as string) : '');
  const path = s('file_path') || s('notebook_path') || s('path');
  const about = (title: string, level: ExplainLevel, ...steps: string[]): Explain => ({
    title,
    level: path && SECRET.test(path) ? 'secret' : level,
    steps: steps.filter(Boolean),
  });
  switch (tool) {
    case 'Bash':
    case 'PowerShell':
      return {
        title: '명령을 실행해도 될까요?',
        ...explainShell(s('command'), tool === 'Bash'),
        why: s('description') || undefined,
      };
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return about('파일을 고쳐도 될까요?', 'change', `고칠 파일: ${base(path)}`);
    case 'Write':
      return about('파일을 써도 될까요?', 'change', `쓸 파일: ${base(path)} (이미 있으면 새 내용으로 바뀌어요)`);
    case 'Read':
      return about('파일을 읽어도 될까요?', 'read', `읽을 파일: ${base(path)}`);
    case 'Grep':
    case 'Glob':
      return about('파일을 찾아봐도 될까요?', 'read', `찾을 것: ${shorten(s('pattern'), 40)}`);
    case 'WebFetch':
      return about(
        '웹페이지를 읽어도 될까요?',
        'net',
        `주소: ${/^https?:\/\/([^/]+)/.exec(s('url'))?.[1] ?? s('url')}`,
      );
    case 'WebSearch':
      return about('웹에서 검색해도 될까요?', 'net', `검색어: ${shorten(s('query'), 60)}`);
    default: {
      const [, server, name] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? [];
      return server
        ? about('외부 도구를 써도 될까요?', 'unknown', `${server}의 ${name}`)
        : about('이 도구를 써도 될까요?', 'unknown', tool);
    }
  }
}
