// Hook event → pet state (SPEC 3-3). Pure: no fs, no clock.
import type { PetState, PetStateName, Reaction } from '@shared/types';
import { notificationMessage, shorten, toolDone, toolNow } from './messages';
import { TERMINAL_ONLY } from './permission';
import { reactionFor, toolFailed } from './reactions';

/** The parts of Claude Code's hook stdin JSON we use. */
export interface HookInput {
  hook_event_name?: string;
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  source?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  tool_response?: unknown;
  error?: string;
  message?: string;
}

export interface Decision {
  state: PetStateName;
  message: string;
  reaction: Reaction;
}

const SESSION_START: Record<string, string> = {
  resume: '이전 대화 이어서 시작',
  continue: '이전 대화 이어서 시작',
  clear: '대화 비우고 새로 시작',
  compact: '요약 끝, 이어서 준비 완료',
};

const say = (state: PetStateName, message: string, reaction: Reaction = ''): Decision => ({ state, message, reaction });
const failed = (tool: string) => say('error', `실패: ${shorten(tool, 10)} → 다른 방법 찾는 중`);

/** `fallbackEvent` is the event name passed on argv, used when stdin has none. */
export function decide(d: HookInput, fallbackEvent = ''): Decision | null {
  const event = d.hook_event_name || fallbackEvent;
  const tool = d.tool_name ?? '';
  const input = d.tool_input ?? {};

  switch (event) {
    case 'SessionStart':
      return say('idle', SESSION_START[d.source ?? ''] ?? '새 세션 시작, 준비 완료');
    case 'UserPromptSubmit':
      return say('thinking', '요청 받음, 생각 중');
    case 'PreToolUse': {
      const r = reactionFor(event, tool, input, undefined);
      return r ? say('working', r.message, r.reaction) : say('working', toolNow(tool, input));
    }
    case 'PostToolUse': {
      const r = reactionFor(event, tool, input, d.tool_response);
      if (r) return say(r.reaction === 'despair' ? 'error' : 'working', r.message, r.reaction);
      return toolFailed(d.tool_response) ? failed(tool) : say('working', toolDone(tool, input));
    }
    case 'PostToolUseFailure': {
      const r = reactionFor('PostToolUse', tool, input, { error: d.error || 'failed' });
      return r ? say('error', r.message, r.reaction) : failed(tool);
    }
    case 'PermissionRequest':
      if (TERMINAL_ONLY.includes(tool)) return say('waiting', '확인 필요: 터미널을 봐 주세요');
      return say('waiting', `허락 필요: ${tool || '작업'} 실행해도 될까요?`);
    case 'Notification': {
      const m = notificationMessage(d.message);
      return m ? say('waiting', m) : say('done', '다 끝났어요, 다음 지시 기다리는 중');
    }
    case 'Stop':
      return say('done', '전체 작업 끝! 결과 확인해 보세요');
    case 'SubagentStop':
      return say('working', '보조 작업 1개 끝 → 본 작업 계속');
    case 'PreCompact':
      return say('thinking', '대화가 길어서 요약 정리 중');
    case 'SessionEnd':
      return say('sleep', '세션 종료, 수고하셨어요');
    default:
      return null;
  }
}

const projectName = (cwd: string | undefined): string => (cwd ?? '').split(/[\\/]/).filter(Boolean).pop() ?? '';

/** Full state.json record, or null when the event is ignored. */
export function buildState(d: HookInput, now: number, fallbackEvent = ''): PetState | null {
  const r = decide(d, fallbackEvent);
  if (!r) return null;
  return {
    ...r,
    event: d.hook_event_name || fallbackEvent,
    tool: d.tool_name ?? '',
    project: projectName(d.cwd),
    session: d.session_id ?? '',
    ts: now,
  };
}
