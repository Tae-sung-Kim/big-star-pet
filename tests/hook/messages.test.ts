import { describe, expect, it } from 'vitest';
import { base, notificationMessage, shorten, toolDone, toolNow } from '../../src/hook/messages';

describe('base', () => {
  it('keeps only the file name (posix and windows)', () => {
    expect(base('/a/b/c.ts')).toBe('c.ts');
    expect(base('D:\\a\\b.gd')).toBe('b.gd');
    expect(base('D:/a/b/')).toBe('b');
    expect(base(undefined)).toBe('');
  });
});

describe('shorten', () => {
  it('collapses whitespace and cuts with …', () => {
    expect(shorten('a  b\n c')).toBe('a b c');
    expect(shorten('abcdef', 4)).toBe('abc…');
    expect(shorten('abcd', 4)).toBe('abcd');
  });
});

describe('toolNow', () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ['Read', { file_path: 'D:\\a\\b.gd' }, '파일 읽는 중: b.gd'],
    ['Edit', { file_path: '/x/y.ts' }, '코드 수정 중: y.ts'],
    ['MultiEdit', { file_path: '/x/y.ts' }, '코드 수정 중: y.ts'],
    ['Write', { file_path: '/x/y.ts' }, '파일 작성 중: y.ts'],
    ['NotebookEdit', { notebook_path: '/x/n.ipynb' }, '노트북 수정 중: n.ipynb'],
    ['Bash', { command: 'ls', description: 'List files' }, '명령 실행 중: List files'],
    ['Bash', { command: 'ls -la' }, '명령 실행 중: ls -la'],
    ['PowerShell', { command: 'dir' }, '명령 실행 중: dir'],
    ['Grep', { pattern: 'foo' }, '코드 검색 중: foo'],
    ['Glob', { pattern: '**/*.ts' }, '파일 찾는 중: **/*.ts'],
    ['LS', { path: '/a/src' }, '폴더 확인 중: src'],
    ['WebSearch', { query: 'electron' }, '웹 검색 중: electron'],
    ['WebFetch', { url: 'https://example.com/a/b' }, '웹페이지 읽는 중: example.com'],
    ['Task', { description: 'scan' }, '보조 에이전트에게 맡김: scan'],
    ['Agent', { description: 'scan' }, '보조 에이전트에게 맡김: scan'],
    ['TodoWrite', {}, '할 일 목록 정리 중'],
    ['TaskCreate', { subject: 'fix' }, '할 일 추가: fix'],
    ['TaskUpdate', { status: 'completed' }, '할 일 하나 완료 체크'],
    ['TaskUpdate', { status: 'in_progress' }, '할 일 상태 바꾸는 중'],
    ['Skill', { skill: 'verify' }, '스킬 불러오는 중: verify'],
    ['mcp__github_server_long__create_issue', {}, '외부 도구 사용 중: github_serv…'],
    ['Unknown', {}, 'Unknown 사용 중'],
    ['', {}, '도구 사용 중'],
  ];
  it.each(cases)('%s %j', (tool, input, want) => {
    expect(toolNow(tool, input)).toBe(want);
  });

  it('cuts at 28 chars with …', () => {
    const msg = toolNow('Bash', { command: 'x'.repeat(50) });
    expect(msg).toHaveLength(28);
    expect(msg.endsWith('…')).toBe(true);
  });

  it('drops a trailing colon when the target is empty', () => {
    expect(toolNow('Read', {})).toBe('파일 읽는 중');
    expect(toolNow('Grep', {})).toBe('코드 검색 중');
  });
});

describe('toolDone', () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ['Read', { file_path: 'D:\\a\\b.gd' }, '읽기 완료: b.gd → 다음 단계'],
    ['Edit', { file_path: '/x/y.ts' }, '수정 완료: y.ts → 다음 단계'],
    ['MultiEdit', { file_path: '/x/y.ts' }, '수정 완료: y.ts → 다음 단계'],
    ['Write', { file_path: '/x/y.ts' }, '작성 완료: y.ts → 다음 단계'],
    ['Bash', {}, '명령 실행 완료 → 결과 확인 중'],
    ['PowerShell', {}, '명령 실행 완료 → 결과 확인 중'],
    ['Grep', {}, '검색 완료 → 결과 확인 중'],
    ['Glob', {}, '찾기 완료 → 결과 확인 중'],
    ['WebSearch', {}, '웹 검색 완료 → 내용 정리 중'],
    ['WebFetch', {}, '웹페이지 읽기 완료 → 내용 정리 중'],
    ['NotebookEdit', {}, 'NotebookEdit 완료 → 다음 단계'],
    ['mcp__verylongservername__x', {}, 'mcp__verylo… 완료 → 다음 단계'],
    ['', {}, '완료 → 다음 단계'],
  ];
  it.each(cases)('%s', (tool, input, want) => {
    expect(toolDone(tool, input)).toBe(want);
  });
});

describe('notificationMessage', () => {
  it('maps Claude Code notifications', () => {
    expect(notificationMessage('Claude needs your permission to use Bash')).toBe('허락 필요: Bash 실행해도 될까요?');
    expect(notificationMessage('Claude needs your permission')).toBe('허락 필요: 터미널에서 승인해 주세요');
    expect(notificationMessage('Claude is waiting for your input')).toBeNull();
    expect(notificationMessage('Session idle')).toBeNull();
    expect(notificationMessage('Something happened in the background now')).toBe('확인 필요: Something happene…');
    expect(notificationMessage('')).toBe('확인 필요: 터미널을 봐 주세요');
    expect(notificationMessage(undefined)).toBe('확인 필요: 터미널을 봐 주세요');
  });
});
