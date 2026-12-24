# big-star-pet — 작업 규칙

Claude Code 상태에 반응하는 데스크톱 펫. 이미 동작하는 v1(`reference/`)을
**TypeScript + 테스트 + 설치 파일**을 갖춘 구조로 다시 만드는 프로젝트다.
기능을 늘리는 게 아니라 **같은 동작을 더 깔끔하게** 만드는 게 목표다.

## 먼저 읽을 것
1. `docs/SPEC.md` — 기능 명세. 동작의 기준은 이 문서다.
2. `docs/ARCHITECTURE.md` — 폴더 구조, 프로세스, IPC 채널.
3. `docs/PLAN.md` — 단계별 계획과 완료 기준.
4. `docs/PROGRESS.md` — 어디까지 했는지. 작업 시작 전에 항상 확인.

## 작업 방식
- **한 번에 한 단계(Phase)만** 진행한다. 단계가 끝나면 멈추고 결과를 보고한다.
- 단계를 시작하기 전에 그 단계에서 만들 파일과 순서를 짧게 계획하고 진행한다.
- 단계를 끝내기 전에 반드시 `pnpm verify`(타입 검사 + 린트 + 테스트 + 빌드)를 통과시킨다.
- 끝나면 `docs/PROGRESS.md`에 한 일, 남은 일, 사람이 직접 확인해야 할 것을 적는다.
- 명세가 애매하면 `reference/`의 동작을 따른다. 그래도 애매하면 추측하지 말고 물어본다.

## reference/ 사용법
- v1 전체 코드다. **동작을 확인하는 정답지**로만 쓴다.
- 그대로 복사하지 말고 아래 구조에 맞게 TypeScript 모듈로 옮긴다.
- v1에는 대화하면서 덧붙인 흔적(안 쓰는 CSS, `ask-folder` 채널 등)이 있다. 명세에 없는 건 옮기지 않는다.
- `reference/`는 수정하지 않는다.

## 기술 스택 (바꾸지 말 것)
- Electron + electron-vite + TypeScript(strict)
- 렌더러: 프레임워크 없이 TS + DOM (가볍게 유지). SVG 캐릭터는 파일로 분리.
- 테스트: Vitest. 순수 로직은 반드시 단위 테스트.
- 린트/포맷: Biome (`biome.json`, 마크다운은 포맷하지 않음)
- 패키지 매니저: pnpm
- 설치 파일: electron-builder (Windows nsis, macOS dmg)
- hook 스크립트는 Electron 없이 `node`로 바로 실행되는 단일 CJS 파일로 빌드한다 (빠르게 끝나야 함).

## 꼭 지킬 것
- **사용자의 실제 `~/.claude/settings.json`을 테스트에서 건드리지 않는다.**
  경로는 항상 `src/shared/paths.ts`를 거치고, 테스트는 `BIG_STAR_PET_HOME`, `CLAUDE_CONFIG_DIR` 환경 변수로 임시 폴더를 쓴다.
- `pnpm run setup`처럼 실제 설정을 바꾸는 명령은 사람에게 먼저 묻고 실행한다.
- 기존 statusLine은 절대 바꾸지 않는다 (v1이 바꿔놓은 경우만 백업에서 복원).
- hook은 아무것도 출력하지 않고, 어떤 경우에도 exit 0, 3초 안에 끝나야 한다.
  예외는 둘: `PermissionRequest`는 펫의 답을 최대 5분 기다리고 결정 JSON만 출력한다 (SPEC 3-6).
  `Stop`은 예약한 지시가 있을 때만 그 지시를 JSON으로 출력한다 (SPEC 5-8).
- 사용자 질문은 **stdin으로만** `claude`에 넘긴다. 명령줄 인자에 사용자 입력을 넣지 않는다.
- 렌더러: `contextIsolation: true`, `nodeIntegration: false`, CSP 유지. preload로 노출하는 이름은 `petApi` 하나.
  (주의: 렌더러에서 `window.pet` 같은 이름으로 전역 변수를 만들지 말 것. v1에서 이름 충돌로 스크립트 전체가 죽은 적 있음)
- 경로는 `path` 모듈로 만들고, hook 명령에 넣는 경로는 `/`로 바꾼다 (Windows Git Bash 호환).
- Windows와 macOS 둘 다 동작해야 한다. 한쪽 전용 코드는 `process.platform`으로 분기한다.

## 범위 밖 (요청 없으면 만들지 말 것)
레벨업/경험치, 오늘의 리포트, 답변 스트리밍, 대화 저장, 산책, 흔들기 반응,
statusLine 연동, 모델 변경, 웹/데스크톱 앱 대화 연동. 가볍게 쓰는 펫이 목표다.

## 문구
- UI 문구는 한국어, 짧고 존댓말 톤 (v1의 반말에서 바꿈). 코드/주석/커밋은 영어.
- 상태 문구, 혼잣말, 리액션 문구는 `docs/SPEC.md`의 표를 그대로 쓴다.

## 명령
- `pnpm dev` 개발 실행 / `pnpm build` 빌드 / `pnpm test` 테스트
- `pnpm verify` 단계 마무리 검사 (typecheck + lint + test + build)
- `pnpm run setup` / `remove` / `check` hooks 설치·제거·검사
- `pnpm dist` 설치 파일 만들기

## 단축 명령 (.claude/commands)
- `/next-phase` 다음 단계 진행
- `/verify` 검사 돌리고 고치기
- `/compare <기능>` reference와 동작 비교
