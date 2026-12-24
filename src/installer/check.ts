// pnpm run check: is the pet connected to Claude Code? Read-only except for one test hook run.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readJson } from '@shared/files';
import { paths } from '@shared/paths';
import { devHookPath } from './install';
import { EVENTS, isPetHook, PERMISSION_TIMEOUT, type Settings } from './settings';

const ok = (m: string) => console.log(`  ✔ ${m}`);
const info = (m: string) => console.log(`    ${m}`);
let problems = 0;
const bad = (m: string) => {
  console.log(`  ✖ ${m}`);
  problems++;
};

const settingsPath = paths.settings();
const hookPath = devHookPath().replace(/\\/g, '/');

console.log('\n[1] Claude Code 설정 파일');
let settings: Settings | null = null;
if (!existsSync(settingsPath)) {
  bad(`${settingsPath} 없음`);
  info('→ pnpm run setup 먼저 실행');
} else {
  try {
    settings = JSON.parse(readFileSync(settingsPath, 'utf8')) as Settings;
    ok(settingsPath);
  } catch {
    bad('settings.json 이 JSON 형식이 깨져 있음 → Claude Code가 설정을 통째로 무시할 수 있음');
  }
}

console.log('\n[2] 펫 hooks 등록 여부');
if (settings) {
  if (settings.disableAllHooks) bad('"disableAllHooks": true 가 켜져 있음 → hooks가 전부 꺼진 상태');
  const events: string[] = [];
  const hookFiles = new Set<string>();
  for (const [ev, groups] of Object.entries(settings.hooks ?? {})) {
    for (const g of Array.isArray(groups) ? groups : []) {
      for (const h of g?.hooks ?? []) {
        if (!isPetHook(h)) continue;
        events.push(ev);
        if (ev === 'PermissionRequest' && (h.timeout ?? 0) < PERMISSION_TIMEOUT) {
          bad(`허락 대기 시간이 예전 값(${h.timeout}초)`);
          info('→ pnpm run setup 다시 실행');
        }
        const m = /"([^"]+)"/.exec(h.command ?? '');
        if (m?.[1]) hookFiles.add(m[1]);
      }
    }
  }
  if (!events.length) {
    bad('펫 hooks가 없음');
    info('→ 이 폴더에서 pnpm run setup 실행');
  } else {
    ok(`등록된 이벤트 ${events.length}개: ${events.join(', ')}`);
    const missing = EVENTS.filter((e) => !events.includes(e));
    if (missing.length) {
      bad(`빠진 이벤트 ${missing.length}개: ${missing.join(', ')}`);
      info('→ 예전 버전으로 연결돼 있음. pnpm run setup 다시 실행');
    }
    for (const p of hookFiles) {
      if (existsSync(p)) ok(`hook 파일 있음: ${p}`);
      else {
        bad(`hook 파일이 없음: ${p}`);
        info('→ 폴더를 옮겼거나 빌드 전이면 pnpm run setup 다시');
      }
      if (p !== hookPath) info(`(지금 폴더 경로와 다름: ${hookPath})`);
    }
  }
}

console.log('\n[3] hook 직접 실행 테스트 (펫이 켜져 있으면 지금 점프해야 함)');
if (!existsSync(hookPath)) {
  bad(`hook 빌드 파일 없음: ${hookPath}`);
  info('→ pnpm run build:hook');
} else {
  const r = spawnSync(process.execPath, [hookPath], {
    input: JSON.stringify({ hook_event_name: 'Stop', cwd: process.cwd() }),
    env: { ...process.env, BIG_STAR_PET_ASK: '' },
    timeout: 5000,
  });
  const s = readJson(paths.state()) as { ts?: number } | null;
  if (r.status === 0 && s?.ts && Date.now() - s.ts < 5000) ok(`상태 파일 기록됨: ${paths.state()}`);
  else {
    bad('hook 실행 실패');
    info(String(r.stderr || r.error || ''));
  }
}

console.log('\n[4] node 명령');
const n = spawnSync('node --version', { shell: true, encoding: 'utf8' });
if (n.status === 0) ok(`node ${n.stdout.trim()}`);
else bad('터미널에서 node 명령을 못 찾음 → Claude Code도 hook을 못 돌림');

console.log(`\n${problems ? `문제 ${problems}개 발견. 위 → 안내대로 고쳐 주세요.` : '설정은 모두 정상!'}`);
console.log(`
다음 확인:
  1. Claude Code를 완전히 껐다 다시 켜기 (VS Code는 창 새로고침: Ctrl+Shift+P → "Reload Window")
  2. Claude Code 안에서 /hooks 입력 → 목록에 out/hook/index.cjs 가 보이면 OK
     (외부에서 바뀐 hooks를 검토하라고 뜨면 승인하기)
  3. Claude한테 아무 질문이나 보내기 → 펫이 "생각 중"으로 바뀌면 연결 성공
  4. 펫 우클릭 → 맨 위 "마지막 신호: n초 전" 으로도 확인 가능
`);
