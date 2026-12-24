#!/usr/bin/env node
// Connection check:  npm run check
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const ok = (m) => console.log(`  ✔ ${m}`);
const bad = (m) => console.log(`  ✖ ${m}`);
const info = (m) => console.log(`    ${m}`);

const settingsPath = path.join(os.homedir(), '.claude', 'settings.json');
const stateFile = path.join(os.homedir(), '.claude-pet', 'state.json');
const hookPath = path.join(__dirname, 'hook.js').replace(/\\/g, '/');
let problems = 0;

console.log('\n[1] Claude Code 설정 파일');
let settings = null;
if (!fs.existsSync(settingsPath)) {
  bad(`${settingsPath} 없음`); info('→ npm run setup 먼저 실행'); problems++;
} else {
  try {
    settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    ok(settingsPath);
  } catch (e) {
    bad('settings.json 이 JSON 형식이 깨져 있음 → Claude Code가 설정을 통째로 무시할 수 있음'); problems++;
  }
}

console.log('\n[2] 펫 hooks 등록 여부');
if (settings) {
  if (settings.disableAllHooks) { bad('"disableAllHooks": true 가 켜져 있음 → hooks가 전부 꺼진 상태'); problems++; }
  const found = [];
  const paths = new Set();
  for (const [ev, groups] of Object.entries(settings.hooks || {})) {
    for (const g of groups || []) {
      for (const h of g.hooks || []) {
        if (typeof h.command === 'string' && /hook\.js/.test(h.command) && /claude-pet/.test(h.command)) {
          found.push(ev);
          const m = h.command.match(/"([^"]+)"/);
          if (m) paths.add(m[1]);
        }
      }
    }
  }
  if (!found.length) {
    bad('펫 hooks가 없음'); info('→ 이 폴더에서 npm run setup 실행'); problems++;
  } else {
    ok(`등록된 이벤트 ${found.length}개: ${found.join(', ')}`);
    for (const p of paths) {
      if (fs.existsSync(p)) ok(`hook 파일 있음: ${p}`);
      else { bad(`hook 파일이 없음: ${p}`); info('→ 폴더를 옮겼으면 새 위치에서 npm run setup 다시'); problems++; }
      if (p !== hookPath) info(`(지금 폴더 경로와 다름: ${hookPath})`);
    }
  }
}

console.log('\n[3] hook 직접 실행 테스트 (펫이 켜져 있으면 지금 점프해야 함)');
const r = spawnSync(process.execPath, [path.join(__dirname, 'hook.js')], {
  input: JSON.stringify({ hook_event_name: 'Stop', cwd: process.cwd() }),
  timeout: 5000,
});
const s1 = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : null;
if (r.status === 0 && s1 && Date.now() - s1.ts < 5000) ok(`상태 파일 기록됨: ${stateFile}`);
else { bad('hook 실행 실패'); info(String(r.stderr || r.error || '')); problems++; }

console.log('\n[4] node 명령');
const n = spawnSync('node --version', { shell: true });
if (n.status === 0) ok(`node ${String(n.stdout).trim()}`);
else { bad('터미널에서 node 명령을 못 찾음 → Claude Code도 hook을 못 돌림'); problems++; }

console.log('\n' + (problems ? `문제 ${problems}개 발견. 위 → 안내대로 고쳐줘.` : '설정은 모두 정상!'));
console.log(`
다음 확인:
  1. Claude Code를 완전히 껐다 다시 켜기 (VS Code는 창 새로고침: Ctrl+Shift+P → "Reload Window")
  2. Claude Code 안에서 /hooks 입력 → 목록에 claude-pet/hook.js 가 보이면 OK
     (외부에서 바뀐 hooks를 검토하라고 뜨면 승인하기)
  3. Claude한테 아무 질문이나 보내기 → 펫이 "생각 중"으로 바뀌면 연결 성공
  4. 펫 우클릭 → 맨 위 "마지막 신호: n초 전" 으로도 확인 가능
`);
