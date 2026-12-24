# 단계별 계획 (PLAN)

한 단계씩 진행한다. 각 단계는 **완료 기준을 전부 만족하고 `pnpm verify`가 통과해야** 끝난다.
끝나면 `docs/PROGRESS.md` 업데이트 후 멈추고 보고한다. 사람 확인이 필요한 항목은 따로 적는다.

---

## Phase 0. 프로젝트 뼈대
**할 일**
- electron-vite + TypeScript(strict) 프로젝트 생성 (pnpm). 렌더러 엔트리 2개: `pet`, `chat`.
- Biome(린트+포맷) + Vitest 설정. `src/shared` 경로 별칭. (처음엔 ESLint+Prettier였다가 Biome으로 교체)
- hook 엔트리 `src/hook/index.ts` → `out/hook/index.cjs` 단일 파일 빌드 설정 (Electron 없이 실행).
- package.json scripts:
  `dev, build, typecheck, lint, test, verify(= typecheck && lint && test && build), setup, remove, check, demo, show, hide, toggle, reset, dist`
- `.gitignore`(node_modules, out, dist), `resources/`에 `reference/icon.png`, `icon.ico` 복사.

**완료 기준**
- [ ] `pnpm verify` 통과 (빈 테스트 1개 포함)
- [ ] `pnpm dev`로 투명한 빈 펫 창이 뜸 (사람 확인)
- [ ] `node out/hook/index.cjs < /dev/null` 이 출력 없이 exit 0

---

## Phase 1. shared + hook
**할 일**: `shared/paths, types, files, config`, `hook/decide, messages, reactions, sessions, index`
**테스트 (필수)**
- SPEC 3-3 표의 모든 행 (SessionStart source 4종, Notification 5종 포함)
- SPEC 3-4 도구별 진행/완료 문구 (Windows 경로 `D:\a\b.gd` → `b.gd` 포함)
- SPEC 3-5 리액션: rm -rf / -fr / Remove-Item -Recurse, push --force / -f / --force-with-lease,
  vitest 성공/실패, pnpm test, git commit 성공 / nothing to commit, git push, 일반 명령은 리액션 없음
- 28자 자르기, 끝 `:` 제거
- `BIG_STAR_PET_ASK` 있으면 아무것도 안 씀
- sessions.json 15개 유지, `ended`
- writeJsonAtomic 동작

**완료 기준**
- [ ] 위 테스트 전부 통과
- [ ] 임시 HOME으로 `echo '{"hook_event_name":"Stop"}' | BIG_STAR_PET_HOME=... node out/hook/index.cjs` → state.json 생성

---

## Phase 2. installer (setup / remove / check)
**할 일**: `installer/settings.ts`(순수), `install.ts`, `check.ts`, `scripts/demo.ts`, `scripts/command.ts`
**테스트 (필수, 전부 임시 폴더)**
- 빈 설정 → 9개 이벤트 등록, PreToolUse/PostToolUse만 matcher '*'
- 두 번 실행해도 중복 없음
- 기존 다른 hook 유지
- v1 hook(`D:/claude-pet/hook.js`)이 있으면 교체됨
- `--remove` 후 펫 hook 없음, 다른 hook 유지, 비면 hooks 키 삭제
- 깨진 JSON이면 변경 없이 에러
- 백업 파일 생성
- statusLine: 다른 statusLine은 그대로 / 펫 statusLine이면 가장 오래된 비펫 백업으로 복원 / 백업에 없으면 삭제

**완료 기준**
- [ ] 위 테스트 통과
- [ ] 실제 설정에 `pnpm run setup`은 **사람에게 묻고** 실행. 실행했다면 `pnpm run check` 결과 첨부

---

## Phase 3. 펫 창
**할 일**: `main/index, petWindow, menu, tray, commands, ipc`, `preload`, `renderer/pet/*`, `skins/*.svg`
- SVG 6종 + 공통 얼굴을 `reference/index.html`에서 옮겨 파일로 분리
- 상태 7종 표시, 말풍선 색/2줄, 배지, 타이머 (SPEC 4-4, 4-5)
- 드래그(main이 커서 따라감), 클릭 쓰다듬기, 더블클릭(채팅창은 Phase 4에서 연결), 휠 크기, 숨기기 버튼
- 메뉴 구조 (SPEC 4-3), 트레이, 전역 단축키, 단일 인스턴스, command.json, config 저장
- 웃긴 소품, 리액션, 시즌, 혼잣말, 경과 시간/프로젝트 표시 (SPEC 4-6 ~ 4-11)

**테스트 (필수)**: `label.ts`(프로젝트 접두사·n분째·n분 걸림), `chatter.ts`(시간대/요일별 후보, 캐릭터 대사 포함), `season.ts`(경계 날짜), `menu.ts` 템플릿(체크 상태 반영)

**완료 기준**
- [ ] 테스트 통과
- [ ] `pnpm dev` + `pnpm run demo` 로 7개 상태가 순서대로 바뀜 (사람 확인)
- [ ] 드래그/휠/숨기기/단축키/트레이/메뉴 동작 (사람 확인 체크리스트를 PROGRESS에 작성)

---

## Phase 4. 채팅창
**할 일**: `main/chatWindow, ask, transcript`, `renderer/chat/*`
- 별도 창, 이동/크기/저장/기본 위치/초기화 (SPEC 5-1, 7)
- Claude 탭: 바로 답변 + `앱으로 ↗` (SPEC 5-3)
- Code 탭: 대화 목록, 꼬리 읽기, 따라가기, fork 질문 (SPEC 5-4)
- 질문 공통, 취소, PATH 보강 (SPEC 5-5)
- 마크다운 + 복사 버튼 (SPEC 5-6), 캐릭터별 테마와 글씨 대비 (SPEC 5-7)

**테스트 (필수)**
- `markdown.ts`: 이스케이프(`<script>` 무력화), 코드 블록, 인라인 코드, 굵게
- `transcript.ts`: SPEC 5-4 표의 모든 항목, 반쯤 써진 마지막 줄, 파일이 줄었을 때, 800KB 꼬리에서 첫 줄 버리기, 목록 병합·제외
- `ask.ts` 인자 만들기: general / fork 처음 / fork 이후 / 대화 없음, 세션 ID 검증(`^[\w-]+$`), 질문이 인자에 안 들어감
- `ask.ts` 결과 파싱: 정상 / is_error / JSON 아님 + 종료코드 0 / 명령 없음

**완료 기준**
- [ ] 테스트 통과
- [ ] 실제 `claude`로 Claude 탭 질문 1회, Code 탭 질문 1회 성공 (사람 확인)
- [ ] 6개 캐릭터 테마에서 바/셀렉트/펼친 목록 글씨가 다 보임 (사람 확인)

---

## Phase 5. 알림
**할 일**: `main/notify.ts` (판단은 순수 함수), Windows AppUserModelId
**테스트**: waiting은 항상 / Stop은 30초 이상 또는 유휴 30초 이상만 / 1분 미만 문구 / 설정 꺼짐
**완료 기준**
- [ ] 테스트 통과
- [ ] Windows, macOS에서 알림 + 소리 확인 (사람 확인)

---

## Phase 6. 설치 파일
**할 일**: electron-builder 설정 (nsis, dmg), 아이콘, `asarUnpack: out/hook/**`,
설정 메뉴에 `Claude Code 연결`(hook 설치/제거)과 `컴퓨터 켜면 자동 실행` 추가 (SPEC 9).
설치된 앱에서는 hook 경로가 설치 폴더의 unpacked 경로를 가리키게.
**완료 기준**
- [ ] `pnpm dist`로 Windows 설치 파일 생성 (macOS는 Mac에서)
- [ ] 설치 → 메뉴에서 Claude Code 연결 → 상태 반응 확인 (사람 확인)
- [ ] 자동 실행 체크 후 재부팅/재로그인 확인 (사람 확인)

---

## Phase 7. 정리
**할 일**
- reference와 기능 비교 (`/compare` 로 기능별 점검), 빠진 것 목록 작성
- README.md (설치, 사용법, 상태 표, 리액션 표, 명령, 지우는 법)
- 안 쓰는 코드/CSS 제거, 린트 경고 0
- `docs/PORTFOLIO.md`: 구조 설명(hook → 파일 → 폴링 → IPC), 어려웠던 점(투명 창 드래그, 대화 파일 꼬리 읽기, 이름 충돌로 렌더러가 죽던 문제, Windows PATH), 테스트 전략
**완료 기준**
- [ ] `pnpm verify` 통과, 린트 경고 0
- [ ] README, PORTFOLIO 작성
