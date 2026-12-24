import { describe, expect, it } from 'vitest';
import type { HookInput } from '../../src/hook/decide';
import { buildState, decide } from '../../src/hook/decide';

const d = (input: HookInput) => decide(input);

describe('decide: SPEC 3-3', () => {
  const rows: [HookInput, string, string][] = [
    [{ hook_event_name: 'SessionStart', source: 'startup' }, 'idle', '새 세션 시작, 준비 완료'],
    [{ hook_event_name: 'SessionStart' }, 'idle', '새 세션 시작, 준비 완료'],
    [{ hook_event_name: 'SessionStart', source: 'resume' }, 'idle', '이전 대화 이어서 시작'],
    [{ hook_event_name: 'SessionStart', source: 'continue' }, 'idle', '이전 대화 이어서 시작'],
    [{ hook_event_name: 'SessionStart', source: 'clear' }, 'idle', '대화 비우고 새로 시작'],
    [{ hook_event_name: 'SessionStart', source: 'compact' }, 'idle', '요약 끝, 이어서 준비 완료'],
    [{ hook_event_name: 'UserPromptSubmit' }, 'thinking', '요청 받음, 생각 중'],
    [
      { hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: '/a/b.ts' } },
      'working',
      '파일 읽는 중: b.ts',
    ],
    [
      { hook_event_name: 'PostToolUse', tool_name: 'Read', tool_input: { file_path: '/a/b.ts' }, tool_response: {} },
      'working',
      '읽기 완료: b.ts → 다음 단계',
    ],
    [
      {
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'ls' },
        tool_response: { is_error: true },
      },
      'error',
      '실패: Bash → 다른 방법 찾는 중',
    ],
    [{ hook_event_name: 'PostToolUseFailure', tool_name: 'Edit' }, 'error', '실패: Edit → 다른 방법 찾는 중'],
    [{ hook_event_name: 'PermissionRequest', tool_name: 'Bash' }, 'waiting', '허락 필요: Bash 실행해도 될까요?'],
    [{ hook_event_name: 'PermissionRequest' }, 'waiting', '허락 필요: 작업 실행해도 될까요?'],
    [
      { hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion' },
      'waiting',
      '확인 필요: 터미널을 봐 주세요',
    ],
    [
      { hook_event_name: 'Notification', message: 'Claude needs your permission to use Write' },
      'waiting',
      '허락 필요: Write 실행해도 될까요?',
    ],
    [
      { hook_event_name: 'Notification', message: 'Claude needs your permission' },
      'waiting',
      '허락 필요: 터미널에서 승인해 주세요',
    ],
    [
      { hook_event_name: 'Notification', message: 'Claude is waiting for your input' },
      'done',
      '다 끝났어요, 다음 지시 기다리는 중',
    ],
    [{ hook_event_name: 'Notification', message: 'Build ok' }, 'waiting', '확인 필요: Build ok'],
    [{ hook_event_name: 'Notification' }, 'waiting', '확인 필요: 터미널을 봐 주세요'],
    [{ hook_event_name: 'Stop' }, 'done', '전체 작업 끝! 결과 확인해 보세요'],
    [{ hook_event_name: 'SubagentStop' }, 'working', '보조 작업 1개 끝 → 본 작업 계속'],
    [{ hook_event_name: 'PreCompact' }, 'thinking', '대화가 길어서 요약 정리 중'],
    [{ hook_event_name: 'SessionEnd' }, 'sleep', '세션 종료, 수고하셨어요'],
  ];
  it('a failed test command despairs', () => {
    const failure = { hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', error: 'Exit code 1' };
    expect(d({ ...failure, tool_input: { command: 'pnpm test' } })).toEqual({
      state: 'error',
      message: '테스트 실패… 좌절 중',
      reaction: 'despair',
    });
    expect(d({ ...failure, tool_input: { command: 'ls' } })?.reaction).toBe('');
  });
  it.each(rows)('%j', (input, state, message) => {
    expect(d(input)).toEqual({ state, message, reaction: '' });
  });

  it('unknown or missing events are not recorded', () => {
    expect(d({ hook_event_name: 'Whatever' })).toBeNull();
    expect(d({})).toBeNull();
  });

  it('uses the fallback event name (argv) when the input has none', () => {
    expect(decide({}, 'Stop')?.state).toBe('done');
  });

  it('reactions override tool messages', () => {
    expect(d({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'rm -rf out' } })).toEqual({
      state: 'working',
      message: '으악!! rm -rf 라니요!!',
      reaction: 'scream',
    });
    expect(
      d({
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test' },
        tool_response: { stdout: '3 failed' },
      }),
    ).toEqual({ state: 'error', message: '테스트 실패… 좌절 중', reaction: 'despair' });
    expect(
      d({
        hook_event_name: 'PostToolUse',
        tool_name: 'Bash',
        tool_input: { command: 'git push' },
        tool_response: { stdout: 'ok' },
      }),
    ).toEqual({ state: 'working', message: '푸시 완료! 슝~', reaction: 'rocket' });
  });
});

describe('buildState', () => {
  it('fills every PetState field', () => {
    expect(
      buildState(
        { hook_event_name: 'PreToolUse', tool_name: 'Read', cwd: 'D:\\dev\\my-game', session_id: 's1', tool_input: {} },
        123,
      ),
    ).toEqual({
      state: 'working',
      message: '파일 읽는 중',
      event: 'PreToolUse',
      tool: 'Read',
      project: 'my-game',
      session: 's1',
      reaction: '',
      ts: 123,
    });
  });

  it('returns null for ignored events', () => {
    expect(buildState({ hook_event_name: 'Nope' }, 1)).toBeNull();
  });
});
