#!/usr/bin/env node
// Claude Code hook -> writes ~/.claude-pet/state.json for the pet.
// Must be fast, print nothing, and never fail (exit 0 always).
const fs = require('fs');
const path = require('path');
const os = require('os');

const DIR = path.join(os.homedir(), '.claude-pet');
const FILE = path.join(DIR, 'state.json');

// what Claude is doing right now, per tool: [verb, what to show after it]
const base = (p) => String(p || '').split(/[\\/]/).filter(Boolean).pop() || '';
const TOOL_MSG = {
  Read: (i) => `파일 읽는 중: ${base(i.file_path)}`,
  Edit: (i) => `코드 수정 중: ${base(i.file_path)}`,
  MultiEdit: (i) => `코드 수정 중: ${base(i.file_path)}`,
  Write: (i) => `파일 작성 중: ${base(i.file_path)}`,
  NotebookEdit: (i) => `노트북 수정 중: ${base(i.notebook_path)}`,
  Bash: (i) => `명령 실행 중: ${i.description || i.command || ''}`,
  PowerShell: (i) => `명령 실행 중: ${i.description || i.command || ''}`,
  Grep: (i) => `코드 검색 중: ${i.pattern || ''}`,
  Glob: (i) => `파일 찾는 중: ${i.pattern || ''}`,
  LS: (i) => `폴더 확인 중: ${base(i.path)}`,
  WebSearch: (i) => `웹 검색 중: ${i.query || ''}`,
  WebFetch: (i) => `웹페이지 읽는 중: ${(String(i.url || '').match(/^https?:\/\/([^/]+)/) || [])[1] || ''}`,
  Task: (i) => `보조 에이전트에게 맡김: ${i.description || ''}`,
  Agent: (i) => `보조 에이전트에게 맡김: ${i.description || ''}`,
  TodoWrite: () => '할 일 목록 정리 중',
  TaskCreate: (i) => `할 일 추가: ${i.subject || ''}`,
  TaskUpdate: (i) => (i.status === 'completed' ? '할 일 하나 완료 체크' : '할 일 상태 바꾸는 중'),
  Skill: (i) => `스킬 불러오는 중: ${i.skill || ''}`,
};
// after a tool finished successfully
const TOOL_DONE = {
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

function shorten(s, n = 24) {
  if (!s) return '';
  s = String(s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
const clean = (s) => String(s).replace(/:\s*$/, '').replace(/\s+→/, ' →');

function toolNow(tool, input) {
  const f = TOOL_MSG[tool];
  if (f) return clean(shorten(f(input || {}), 28));
  if (tool.startsWith('mcp__')) return `외부 도구 사용 중: ${shorten(tool.split('__')[1] || '', 12)}`;
  return `${tool || '도구'} 사용 중`;
}
function toolDone(tool, input) {
  const f = TOOL_DONE[tool];
  if (f) return clean(shorten(f(input || {}), 28));
  return `${tool ? shorten(tool, 12) + ' ' : ''}완료 → 다음 단계`;
}

function notificationMessage(msg) {
  if (!msg) return '확인 필요: 터미널 봐줘';
  const perm = msg.match(/permission to use (\S+)/i);
  if (perm) return `허락 필요: ${perm[1]} 실행해도 돼?`;
  if (/permission/i.test(msg)) return '허락 필요: 터미널에서 승인해줘';
  if (/waiting for your input|idle/i.test(msg)) return null; // finished, just waiting -> not an alert
  return `확인 필요: ${shorten(msg, 18)}`;
}

function toolFailed(r) {
  if (!r || typeof r !== 'object') return false;
  return r.is_error === true || r.success === false || r.error != null && r.error !== '';
}

// fun reactions for a few well-known commands: [reaction, message]
const TEST_RE = /\b(npm|pnpm|yarn|bun)\s+(run\s+)?test\b|\b(jest|vitest|pytest|mocha|playwright test|go test|cargo test|phpunit|rspec)\b|--run-tests|\btest\b.*\.(gd|py|js|ts)\b/i;
function bashText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  return [r.stdout, r.stderr, r.output, r.error].filter(Boolean).join('\n');
}
function reactionFor(ev, tool, input, resp) {
  if (tool !== 'Bash' && tool !== 'PowerShell') return null;
  const cmd = String(input.command || '');
  if (ev === 'PreToolUse') {
    if (/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r|Remove-Item\b.*-Recurse/i.test(cmd)) return ['scream', '으악!! rm -rf 다!!'];
    if (/\bgit\s+push\b.*(--force\b|\s-f\b|--force-with-lease)/.test(cmd)) return ['faint', '강제 푸시…?! (기절)'];
    return null;
  }
  if (ev !== 'PostToolUse') return null;
  const out = bashText(resp);
  const failed = toolFailed(resp) || /\b[1-9]\d*\s+(failed|failing|errors?)\b|\bFAIL(ED)?\b|Tests?:\s+\d+ failed|npm ERR!|error Command failed/i.test(out);
  if (TEST_RE.test(cmd)) return failed ? ['despair', '테스트 실패… 좌절 중'] : ['cheer', '테스트 통과! 만세!'];
  if (/\bgit\s+commit\b/.test(cmd) && !failed && !/nothing to commit/i.test(out)) return ['confetti', '커밋 완료! 축하해 🎉'];
  if (/\bgit\s+push\b/.test(cmd) && !failed) return ['rocket', '푸시 완료! 슝~'];
  return null;
}

function decide(d) {
  const ev = d.hook_event_name || process.argv[2] || '';
  const tool = d.tool_name || '';
  const input = d.tool_input || {};
  switch (ev) {
    case 'SessionStart':
      return ['idle', d.source === 'resume' || d.source === 'continue' ? '이전 대화 이어서 시작' : d.source === 'clear' ? '대화 비우고 새로 시작' : d.source === 'compact' ? '요약 끝, 이어서 준비 완료' : '새 세션 시작, 준비 완료'];
    case 'UserPromptSubmit': return ['thinking', '요청 받음, 생각 중'];
    case 'PreToolUse': {
      const r = reactionFor(ev, tool, input, null);
      return r ? ['working', r[1], r[0]] : ['working', toolNow(tool, input)];
    }
    case 'PostToolUse': {
      const r = reactionFor(ev, tool, input, d.tool_response);
      if (r) return [r[0] === 'despair' ? 'error' : 'working', r[1], r[0]];
      return toolFailed(d.tool_response) ? ['error', `실패: ${shorten(tool, 10)} → 다른 방법 찾는 중`] : ['working', toolDone(tool, input)];
    }
    case 'PostToolUseFailure': return ['error', `실패: ${shorten(tool, 10)} → 다른 방법 찾는 중`];
    case 'PermissionRequest': return ['waiting', `허락 필요: ${tool || '작업'} 실행해도 돼?`];
    case 'Notification': {
      const m = notificationMessage(d.message);
      return m ? ['waiting', m] : ['done', '다 끝났어, 다음 지시 기다리는 중'];
    }
    case 'Stop': return ['done', '전체 작업 끝! 결과 확인해봐'];
    case 'SubagentStop': return ['working', '보조 작업 1개 끝 → 본 작업 계속'];
    case 'PreCompact': return ['thinking', '대화가 길어서 요약 정리 중'];
    case 'SessionEnd': return ['sleep', '세션 종료, 수고했어'];
    default: return null;
  }
}

// questions asked from the pet itself: the pet shows those states on its own
if (process.env.CLAUDE_PET_ASK) process.exit(0);

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (c) => (input += c));
process.stdin.on('end', () => {
  try {
    let d = {};
    try { d = JSON.parse(input || '{}'); } catch (_) {}
    const r = decide(d);
    if (!r) return process.exit(0);
    const [state, message, reaction] = r;
    const cwd = d.cwd || '';
    const out = {
      state,
      message,
      event: d.hook_event_name || process.argv[2] || '',
      tool: d.tool_name || '',
      project: cwd.split(/[\\/]/).filter(Boolean).pop() || '',
      session: d.session_id || '',
      reaction: reaction || '',
      ts: Date.now(),
    };
    fs.mkdirSync(DIR, { recursive: true });
    const tmp = FILE + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(out));
    fs.renameSync(tmp, FILE);

    // remember where each session's conversation file lives (for the "터미널" tab)
    if (d.session_id && d.transcript_path) {
      const SFILE = path.join(DIR, 'sessions.json');
      let ss = {};
      try { ss = JSON.parse(fs.readFileSync(SFILE, 'utf8')); } catch (_) {}
      ss[d.session_id] = {
        transcript: d.transcript_path,
        project: out.project,
        cwd,
        ts: Date.now(),
        ended: out.event === 'SessionEnd',
      };
      const keep = Object.entries(ss).sort((a, b) => b[1].ts - a[1].ts).slice(0, 15);
      const stmp = SFILE + '.' + process.pid + '.tmp';
      fs.writeFileSync(stmp, JSON.stringify(Object.fromEntries(keep)));
      fs.renameSync(stmp, SFILE);
    }
  } catch (_) {
    // never break Claude Code
  }
  process.exit(0);
});
// if stdin never closes, don't hang Claude Code
setTimeout(() => process.exit(0), 3000).unref();
