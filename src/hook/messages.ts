// Speech-bubble text for tool use and notifications (SPEC 3-3, 3-4).

type Input = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** File or folder name only. Handles both / and \ separators. */
export const base = (p: unknown): string => str(p).split(/[\\/]/).filter(Boolean).pop() ?? '';

export function shorten(s: string, n = 24): string {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

const clean = (s: string): string => s.replace(/:\s*$/, '').replace(/\s+→/, ' →');
const domain = (url: unknown): string => /^https?:\/\/([^/]+)/.exec(str(url))?.[1] ?? '';

const TOOL_NOW: Record<string, (i: Input) => string> = {
  Read: (i) => `파일 읽는 중: ${base(i.file_path)}`,
  Edit: (i) => `코드 수정 중: ${base(i.file_path)}`,
  MultiEdit: (i) => `코드 수정 중: ${base(i.file_path)}`,
  Write: (i) => `파일 작성 중: ${base(i.file_path)}`,
  NotebookEdit: (i) => `노트북 수정 중: ${base(i.notebook_path)}`,
  Bash: (i) => `명령 실행 중: ${str(i.description) || str(i.command)}`,
  PowerShell: (i) => `명령 실행 중: ${str(i.description) || str(i.command)}`,
  Grep: (i) => `코드 검색 중: ${str(i.pattern)}`,
  Glob: (i) => `파일 찾는 중: ${str(i.pattern)}`,
  LS: (i) => `폴더 확인 중: ${base(i.path)}`,
  WebSearch: (i) => `웹 검색 중: ${str(i.query)}`,
  WebFetch: (i) => `웹페이지 읽는 중: ${domain(i.url)}`,
  Task: (i) => `보조 에이전트에게 맡김: ${str(i.description)}`,
  Agent: (i) => `보조 에이전트에게 맡김: ${str(i.description)}`,
  TodoWrite: () => '할 일 목록 정리 중',
  TaskCreate: (i) => `할 일 추가: ${str(i.subject)}`,
  TaskUpdate: (i) => (i.status === 'completed' ? '할 일 하나 완료 체크' : '할 일 상태 바꾸는 중'),
  Skill: (i) => `스킬 불러오는 중: ${str(i.skill)}`,
};

const TOOL_DONE: Record<string, (i: Input) => string> = {
  Read: (i) => `읽기 완료: ${base(i.file_path)} → 다음 단계`,
  Edit: (i) => `수정 완료: ${base(i.file_path)} → 다음 단계`,
  MultiEdit: (i) => `수정 완료: ${base(i.file_path)} → 다음 단계`,
  Write: (i) => `작성 완료: ${base(i.file_path)} → 다음 단계`,
  Bash: () => '명령 실행 완료 → 결과 확인 중',
  PowerShell: () => '명령 실행 완료 → 결과 확인 중',
  Grep: () => '검색 완료 → 결과 확인 중',
  Glob: () => '찾기 완료 → 결과 확인 중',
  WebSearch: () => '웹 검색 완료 → 내용 정리 중',
  WebFetch: () => '웹페이지 읽기 완료 → 내용 정리 중',
};

export function toolNow(tool: string, input: Input): string {
  const f = TOOL_NOW[tool];
  if (f) return clean(shorten(f(input), 28));
  if (tool.startsWith('mcp__')) return `외부 도구 사용 중: ${shorten(tool.split('__')[1] ?? '', 12)}`;
  return `${tool || '도구'} 사용 중`;
}

export function toolDone(tool: string, input: Input): string {
  const f = TOOL_DONE[tool];
  if (f) return clean(shorten(f(input), 28));
  return `${tool ? `${shorten(tool, 12)} ` : ''}완료 → 다음 단계`;
}

/** null = "finished, waiting for input" (not an alert → shown as done). */
export function notificationMessage(msg: unknown): string | null {
  const m = str(msg);
  if (!m) return '확인 필요: 터미널을 봐 주세요';
  const perm = /permission to use (\S+)/i.exec(m);
  if (perm) return `허락 필요: ${perm[1]} 실행해도 될까요?`;
  if (/permission/i.test(m)) return '허락 필요: 터미널에서 승인해 주세요';
  if (/waiting for your input|idle/i.test(m)) return null;
  return `확인 필요: ${shorten(m, 18)}`;
}
