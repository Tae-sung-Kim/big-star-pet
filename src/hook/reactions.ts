// Fun reactions for a few well-known shell commands (SPEC 3-5).
import type { Reaction } from '@shared/types';

export interface ReactionHit {
  reaction: Exclude<Reaction, ''>;
  message: string;
}

const TEST_RE =
  /\b(npm|pnpm|yarn|bun)\s+(run\s+)?test\b|\b(jest|vitest|pytest|mocha|playwright test|go test|cargo test|phpunit|rspec)\b|--run-tests|\b(node|deno|bun|tsx|ts-node|python3?|py|godot)\b.*\btest\b.*\.(gd|py|js|ts)\b/i;
const FAIL_OUTPUT_RE =
  /\b[1-9]\d*\s+(failed|failing|errors?)\b|\bFAIL(ED)?\b|Tests?:\s+\d+ failed|npm ERR!|error Command failed/i;
const RM_RF_RE = /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r|Remove-Item\b.*-Recurse/i;
const FORCE_PUSH_RE = /\bgit\s+push\b.*(--force\b|\s-f\b|--force-with-lease)/;

/** tool_response counts as failed if it says so explicitly. */
export function toolFailed(r: unknown): boolean {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return o.is_error === true || o.success === false || (o.error != null && o.error !== '');
}

function outputText(r: unknown): string {
  if (typeof r === 'string') return r;
  if (!r || typeof r !== 'object') return '';
  const o = r as Record<string, unknown>;
  return [o.stdout, o.stderr, o.output, o.error].filter((v) => typeof v === 'string' && v).join('\n');
}

export function reactionFor(
  event: string,
  tool: string,
  input: Record<string, unknown>,
  resp: unknown,
): ReactionHit | null {
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const cmd = typeof input.command === 'string' ? input.command : '';

  if (event === 'PreToolUse') {
    if (RM_RF_RE.test(cmd)) return { reaction: 'scream', message: '으악!! rm -rf 라니요!!' };
    if (FORCE_PUSH_RE.test(cmd)) return { reaction: 'faint', message: '강제 푸시…?! (기절)' };
    return null;
  }
  if (event !== 'PostToolUse') return null;

  const out = outputText(resp);
  const failed = toolFailed(resp);
  if (TEST_RE.test(cmd)) {
    return failed || FAIL_OUTPUT_RE.test(out)
      ? { reaction: 'despair', message: '테스트 실패… 좌절 중' }
      : { reaction: 'cheer', message: '테스트 통과! 만세!' };
  }
  if (/\bgit\s+commit\b/.test(cmd) && !failed && !/nothing to commit/i.test(out)) {
    return { reaction: 'confetti', message: '커밋 완료! 축하해요 🎉' };
  }
  if (/\bgit\s+push\b/.test(cmd) && !failed) return { reaction: 'rocket', message: '푸시 완료! 슝~' };
  return null;
}
