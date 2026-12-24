# 진행 상황 (PROGRESS)

각 단계가 끝날 때마다 Claude가 아래 형식으로 추가한다. 최신이 위.

```
## Phase N — 이름 (YYYY-MM-DD)
- 상태: 완료 / 진행 중 / 막힘
- 한 일:
- 테스트: (개수, 통과 여부)
- pnpm verify: 통과 / 실패
- 사람이 확인할 것: (체크리스트)
- 다음 단계 전에 알아둘 것:
```

---

## 두 번째 점검에서 나온 11가지 고침 (2026-12-24, 사람 요청)
- 허락 카드: 셸 주석(`#`)과 `$'…'` 뒤에 숨은 명령을 놓치던 것, 비밀 파일 이름과 되돌리기 어려운 명령 추가
- 자동 대화: 글을 쓰는 중에는 다른 대화로 바꾸지 않음 (SPEC 5-11)
- 커밋·올리기: 충돌이 남은 파일은 막음, 실패하면 새 파일을 되돌림, 물어볼 때 보여준 커밋까지만 올림 (SPEC 5-10). git 오류를 "바뀐 파일 없음"으로 보이던 것 고침
- setup: 바뀔 것이 없으면 백업을 만들지 않음. Claude 실행·답 모으기는 `ask.ts`의 `collect()` 하나로
- 테스트: 커밋 카드가 뜨고 닫히는 흐름 등 추가

## 허락 카드를 쉬운 말로 (2026-12-24, 사람 요청)
- `hook/explain.ts`: 명령을 분석해 하는 일과 조심할 정도를 한국어로, 원문은 접어 둠 (SPEC 4-12)
- `보기만 해요`는 확실히 아는 명령만 있을 때만 나온다. 명령을 추가할 때는 파일을 쓰거나 다른 프로그램을 실행하는 옵션이 있는지 꼭 확인하고 테스트에 넣을 것

## 캐릭터 새 디자인 (2026-12-24, 사람 요청)
- 여섯 캐릭터를 더 둥글고 귀엽게, 표정은 성격대로 (SPEC 4-7). 표정은 각 스킨 파일에, 공통 눈·입·소품은 `face.svg`에
- 코딱이 콧물이 몸에서 떨어져 보이던 것 고침
- 확인: 6캐릭터 × 상태 7가지 + 비명 + 모자 2가지를 그림으로 확인
- 산타·파티·마녀 모자와 머리띠도 같은 스타일로 다시 그리고, 캐릭터마다 자리를 맞춤 (SPEC 4-10)
- 메뉴의 시즌 코스튬, 웃긴 소품을 `설정`에서 `캐릭터` 아래로 옮김 (SPEC 4-3)
- 앱 아이콘(`icon.png` 512px, `icon.ico`)과 트레이 아이콘(`tray*.png`, 작은 크기용으로 단순하게)도 새 두부로

## 작업 목록, 커밋, 올리기(push) (2026-12-24, 사람 요청)
- 추가: 커밋 카드(SPEC 4-13), 우클릭 메뉴에서 새 작업 / 작업 목록 / 변경·커밋 바로 열기, 대화 선택 상자는 작업 목록으로 합침
- SPEC 5-10, 5-11. 새 파일 `main/overview.ts`, `main/commit.ts`
- 확인: 임시 폴더의 앱 + 실제 Claude로 메시지 초안 → 커밋, 임시 저장소로 push
- 사람이 확인할 것 (펫 다시 켜기 뒤):
  - [ ] GitHub로 실제 올리기, 로그인이 풀렸을 때 로그인 창이 뜨는지
  - [ ] 여러 터미널을 쓸 때 작업 목록 상태가 맞는지
  - [ ] 커밋 카드가 너무 자주 뜨지 않는지, 올리기 확인 창이 펫 위에 잘 보이는지
  - [ ] Mac: 로그인 창 / keychain

## 펫만으로 작업하기: 새 작업 + 변경 내용 (2026-12-24, 사람 요청)
- `새 작업` (SPEC 5-9): 폴더 골라 시작, 카드로 허락, 이어서 시키기, 멈추기. 새 파일 `main/work.ts`
- `변경 내용` (SPEC 5-10): 커밋 안 된 변경을 파일별로. 새 파일 `main/changes.ts`, `renderer/chat/diff.ts`
- 펫 작업의 카드는 시간 제한 없이 기다림 (5분 뒤 자동 거절은 사람 요청으로 없앰)
- 확인: 임시 폴더의 앱 + 실제 Claude Code 2.1.357로 시작 → 허용 → 완료 → 이어서 → 멈추기
- 사람이 확인할 것 (펫 다시 켜기 뒤):
  - [ ] `폴더 고르기…` 창이 채팅창 앞에 뜨는지
  - [ ] Mac에서 전부

## 펫에서 더 많이 처리하기 (2026-12-24, 사람 요청)
- 거절 이유, 이번 세션 계속 허용, 질문·계획에 답하기 (SPEC 3-6, 4-12), 다음 지시 예약 (SPEC 5-8). 카드 대기 60초 → 5분
- 카드 `×` 닫기: 답하지 않고 치우기 (터미널에서 허용한 순간은 알 수 없어서)
- 실제 Claude Code 2.1.357로 확인 (임시 프로젝트): 거절 이유 전달, 계속 허용 뒤 다시 안 물음, 예약한 지시 이어서 실행
- 사람이 확인할 것 (`pnpm run setup` + 펫 다시 켜기 + Claude Code 다시 켜기 뒤):
  - [ ] Claude의 선택지 질문에 카드로 답하기, 계획 모드에서 `이대로 시작` / `더 고치기`
  - [ ] 카드에 한글 입력이 되는지, 작은 화면에서 카드가 잘리지 않는지
  - [ ] 작업 중 `예약` → 끝나면 이어서 함, `취소`

## 전체 점검에서 나온 19개 수정 + 터미널에서 거절하면 펫도 알아차림 (2026-12-24, 사람 요청)
- 터미널 거절: hook 이벤트가 안 와서 카드와 말풍선이 남았음 → 기다리는 hook이 대화 파일에서 거절 기록을 찾음 (SPEC 3-6)
  - 한계: 터미널에서 **허용**한 것은 도구가 끝날 때까지 알 방법이 없음. 60초 뒤의 거절, 보조 에이전트의 거절도 못 봄
- 채팅창: 한글 깨짐, 덜 써진 줄 유실, 불필요한 재fork, 취소한 질문이 목록에 뜸, 한국어 Windows의 claude 없음 안내, 시간 초과 문구,
  두 세션 사이 왔다 갔다, 다시 열면 펫 답변이 사라짐, 코드 안의 `**`
- 펫: 채팅 실패 뒤 계속 일하는 척, 모니터 분리, 두 번째 실행, Windows 종료 때 `app.pid`, 잠긴 파일, 커밋 축하 누락
- 삭제: `term-sessions` 채널, hook의 argv 이벤트 이름, `initial`, `hidden` 설정, 중복 함수
- 사람이 확인할 것 (펫을 껐다 켠 뒤):
  - [ ] 터미널에서 거절 → 카드가 바로 사라지고 `거절 확인, 다음 지시 기다리는 중`
  - [ ] 펫에게 연속 질문 → 앞 질문을 기억함, 채팅창을 닫았다 열어도 답변이 남음
  - [ ] 보조 모니터를 빼도 펫이 보임
  - [ ] Mac: `settings.json` 권한(600) 유지

## 이름을 big-star-pet으로 변경 + 점검에서 나온 것 고침 + 펫 이름 (2026-12-24, 사람 요청)
- 이름: 패키지·앱·설치 파일·appId(`com.bigstarpet.app`)·데이터 폴더(`~/.big-star-pet`)·환경 변수(`BIG_STAR_PET_*`) 모두 변경.
  이 문서의 지난 기록과 `reference/`(v1)는 당시 이름 그대로 둠. setup은 예전 이름의 hook도 찾아서 교체함
- git: https://github.com/Tae-sung-Kim/big-star-pet.git, 줄바꿈은 LF 고정(`.gitattributes`, Biome 때문)
- 실패 신호 `PostToolUseFailure` 등록 (총 11개): 그동안 실제 실패는 이 이벤트로 와서 error / 테스트 실패 반응이 안 나왔음
- 상태 신호를 `events/`에 한 건씩 → 여러 세션이 동시에 끝나도 안 놓침
- `waiting`도 10분 뒤 idle, 테스트 파일을 읽기만 할 때 만세 안 함, `check`가 빠진 이벤트를 알려줌, settings.json 원자적 쓰기
- 펫 이름 바꾸기 (메뉴 `캐릭터 > 이름 바꾸기…`), 허락 카드에 남은 시간
- 삭제: `START.md`, `package.zip` (초기 안내문과 옛 소스 묶음)
- 사람이 확인할 것:
  - [ ] 예전 설치본 `Claude Pet` 제거 (다른 앱으로 취급돼서 자동으로 안 바뀜)
  - [ ] 이름 바꾸기, 테스트 실패 때 비구름

## 펫에서 바로 허용/거절 (2026-12-24, 사람 요청)
- 허락이 필요하면 펫 위에 카드(프로젝트, 도구, 입력 전체, `거절` / `허용`). SPEC 3-6, 4-12
- 새 hook 이벤트 `PermissionRequest` (총 10개). 이 이벤트만 최대 60초 기다리고 결정 JSON 출력 (CLAUDE.md 규칙에 예외 추가)
- 새 파일: `shared/requests.ts`, `hook/permission.ts`
- 여러 세션: 요청마다 파일이 따로라 섞이지 않음. `state.json`은 여전히 한 칸 → 말풍선은 마지막 신호만 보이고, 0.25초 안에 다른 세션이 덮어쓰면 끝 알림을 놓칠 수 있음 (안 고침)
- 함께 고침: Windows에서 동시에 쓰면 rename이 실패해 상태가 사라지고 `.tmp`가 남던 문제 → 0.1초까지 재시도 (`writeJsonAtomic`)
- 확인: 임시 폴더의 펫 + 실제 Claude Code 2.1.357 세션 2개 동시 → 하나 허용, 하나 거절이 각각 맞는 세션에 적용. 기다리는 동안 터미널에서도 답할 수 있음
- 테스트: 19파일 240개 통과 / pnpm verify: 통과
- 사람이 확인할 것:
  - [ ] `pnpm run setup` → Claude Code 다시 켜기 (안 하면 카드가 안 뜸)
  - [ ] 펫에서 허용/거절, 터미널에서 먼저 답하면 카드가 사라지는지
  - [ ] VS Code 확장에서도 카드로 답할 수 있는지
  - [ ] Mac: 카드 버튼이 첫 클릭에 눌리는지

## 크기 조절: 그냥 휠 → `Ctrl`+휠 (macOS `Cmd`+휠) (2026-12-06, 사람 요청)
- 이유: 펫이 항상 위에 있어서 다른 창 스크롤 중 지나가면 크기가 바뀌었음
- `src/renderer/pet/main.ts` wheel: `ctrlKey || metaKey`일 때만. 트랙패드 핀치(ctrlKey)도 동작. SPEC 4-2, README 표 수정
- pnpm verify: 통과 (230 테스트)
- 사람이 확인할 것:
  - [ ] Windows: 그냥 휠 → 그대로, `Ctrl`+휠 → 크기 바뀜
  - [ ] Mac: `Cmd`+휠, 트랙패드 핀치 → 크기 바뀜

## `새 대화` 버튼 삭제 → 터미널 대화가 진행되면 자동으로 다시 fork (2026-12-06, 사람 요청)
- 이유: fork는 그 시점 사진이라, 터미널이 더 진행돼도 펫은 옛 내용으로 답했음. `새 대화`가 유일한 갱신 방법이었음
- `AskSessions.baseTs` 추가: fork할 때 터미널 세션 `ts` 기억 → 다음 질문 때 `ts`가 다르면 다시 fork (`buildAsk`, 테스트 추가)
- 삭제: `새 대화` 버튼, `ask-new` IPC, `newConversation`, 셀렉트 변경 때 초기화 호출(대화가 바뀌면 자동으로 다시 fork)
- 알려진 한계: 터미널 대화가 없을 때의 홈 폴더 대화는 초기화 방법이 없음 (앱 재시작 때 초기화)
- 사람이 확인할 것:
  - [ ] 펫에게 질문 → 터미널에서 대화 더 진행 → 펫에게 다시 질문 → 새 터미널 내용을 알고 답함
  - [ ] 터미널이 멈춰 있을 때 연속 질문 → 앞 질문 맥락을 기억함 (매번 다시 fork되지 않음)

## Claude 탭 삭제 → `브라우저로 ↗` 첫 질문 입력칸 (2026-12-06, 사람 요청)
- 이유: Claude 탭은 실제로 `claude -p`(Claude Code)라서 웹/앱 대화 기록·메모리가 없고, 앞 대화를 매번 토큰으로 다시 보냄
- 채팅 창 = Code 탭 하나. 탭 전환·`general` 세션·`GENERAL_PROMPT`·`~/.claude-pet/general/`·`paths.generalDir` 삭제
- `앱으로 ↗` → `브라우저로 ↗`: 누르면 위쪽에 첫 질문 입력칸(`#web-form`), Enter로 `claude.ai/new?q=` 열기 (SPEC 5-3)
- `?q=`의 claude.ai 주의 경고는 끌 수 없음 → 사람이 알고 유지하기로 함
- 함께 고침: Claude 탭에서 `#term-log`가 아래에 같이 보이던 CSS 우선순위 버그 (탭이 없어져서 규칙 자체가 사라짐)
- pnpm verify: 통과 (229 테스트)
- 사람이 확인할 것:
  - [ ] `브라우저로 ↗` → 입력칸 열림, 질문 + Enter → 웹(또는 앱)에 질문이 채워져 열림, 입력칸 닫힘
  - [ ] 입력칸에서 Esc → 입력칸만 닫히고 채팅창은 그대로
  - [ ] 아래 입력창 `보내기`는 그대로 터미널 대화 맥락으로 답함

## `pnpm run shortcut` 다시 추가 (2026-12-04, 사람 요청)
- v1 `make-shortcut.js`의 바탕화면 부분만 `scripts/shortcut.ts`로 (빌드 후 `electron <폴더>`로 실행하는 바로가기)
  - Windows: PowerShell `WScript.Shell`로 `Claude Pet.lnk`, 아이콘 `resources/icon.ico`
  - macOS: `osacompile`로 `~/Applications/Claude Pet.app` + 바탕화면 링크 (Spotlight 검색 가능)
- v1의 `autostart` / `autostart-off`는 안 옮김: 설치본은 메뉴 `컴퓨터 켜면 자동 실행`으로 대체
- 확인: Windows에서 실행 → 바탕화면 `Claude Pet.lnk` 생성, 대상 = 이 폴더의 electron.exe + `"D:\claude-pet-v2"`
- 사람이 확인할 것:
  - [ ] 바탕화면 `Claude Pet` 더블클릭 → 터미널 없이 펫이 뜸
  - [ ] Mac에서 `pnpm run shortcut` → 앱 생성, 더블클릭으로 실행

## 배포 zip + 새 폴더에서 `pnpm install` 고침 (2026-12-04, 사람 요청)
- `INSTALL.md`: A. 설치 파일(Windows) / B. 소스에서 `pnpm install`(Windows·macOS) → 바로 실행(B-1) 또는 설치 파일 만들기(B-2)
- `pnpm release` (`scripts/release.ts`): `pnpm dist` 다음에 실행. 새 의존성 없이 OS 기본 `tar`(bsdtar)로 zip 생성
  - `dist/Claude-Pet-2.0.0.zip` (116MB): 이 OS에서 만든 설치 파일 + INSTALL.md + README.md
  - `dist/Claude-Pet-2.0.0-source.zip` (210KB): src·scripts·tests·resources·docs + 설정 파일 (node_modules/out/dist/reference/.claude 제외)
- **고친 문제**: Electron 45는 설치 스크립트가 없어서 실행 파일을 처음 쓸 때 받는데, 새 폴더에서 `pnpm verify`를 돌리면
  테스트들이 동시에 받으려다 부딪혀 실패했음 → `package.json`에 `postinstall: node node_modules/electron/install.js`
- 확인: 소스 zip을 빈 폴더에 풀고 Windows에서 `pnpm install` → `pnpm verify` 통과 (18파일 231개)
- 사람이 확인할 것:
  - [ ] Mac에서 소스 zip → `pnpm install` → `pnpm verify` → `pnpm dev` / `pnpm dist`

## Phase 7 — 정리 (2026-12-04)

- 상태: 완료
- 한 일:
  - reference와 비교: IPC 채널, main/renderer/chat/transcript 함수 목록을 v2와 하나씩 대조
    → **빠진 기능 없음**. 옮기지 않은 것은 `_REFERENCE.md`가 옮기지 말라고 한 것뿐:
    `ask-folder`·`chat-reset-position`·`chat-toggle` 채널(v1 렌더러도 안 씀), `askCwd`, `make-shortcut.js`(설치 파일 + 자동 실행 메뉴로 대체)
  - 안 쓰는 코드: 다른 파일에서 안 쓰는 export 4개(`appHookPath`, `projectName`, `sendToPet`, `SCALES`)를 모듈 내부로. 타입은 공개 함수 시그니처에 쓰여서 유지
  - 안 쓰는 CSS: pet.css / chat.css의 모든 선택자가 html·ts·svg에서 쓰이는지 검사 → 없음
  - `README.md`(설치, 사용법, 상태·리액션 표, 명령, 지우는 법), `docs/PORTFOLIO.md`(구조, 어려웠던 점, 테스트 전략, v1과 바꾼 것)
  - 문서 맞추기: SPEC 4-3 메뉴 그림에 연결/자동 실행 추가, ARCHITECTURE 폴더 구조에 `config.ts`, `hooks.ts` 추가
- 테스트: 18파일 231개 통과
- pnpm verify: 통과, 린트 경고 0
- 사람이 확인할 것:
  - [ ] README가 실제 설치 과정과 맞는지 (Phase 6 설치 확인하면서 같이)
  - [ ] PORTFOLIO 내용 중 과장되거나 빠진 부분
  - [ ] 앞 단계(3~6)에 남은 체크리스트 — 특히 macOS는 아직 한 번도 실행 안 해봄

## Phase 6 — 설치 파일 (2026-12-04)

- 상태: 완료 (사람 확인 대기)
- 한 일:
  - `electron-builder` 설치 (`pnpm-workspace.yaml`에 `electron-winstaller: false` — 안 쓰는 Squirrel용 빌드 스크립트)
  - `electron-builder.yml`: appId `com.claudepet.app`, Windows nsis(`Claude Pet Setup.exe`, 설치 폴더 선택 가능), macOS dmg(`LSUIElement`로 Dock 아이콘 없음), `asarUnpack: out/hook/**`
  - `installer/settings.ts`: `isConnected(settings, command)` (모든 이벤트에 정확히 이 명령이 있어야 연결됨. v1·다른 폴더의 펫은 연결 아님)
  - `main/hooks.ts`: hook 경로(설치본 `resources/app.asar.unpacked/out/hook/index.cjs`, 개발 `out/hook/index.cjs`), 연결/해제(기존 `installHooks` 재사용, 결과를 대화상자로 안내), 자동 실행
  - 메뉴 `설정` 맨 위: `Claude Code 연결 (hooks 설치)`, `컴퓨터 켜면 자동 실행` (개발 모드에서는 electron.exe가 등록되므로 회색)
  - Windows 알림 ID: 설치본은 appId, 개발은 `process.execPath`. 알림 아이콘을 `nativeImage`로 (asar 안 경로 대응)
- 직접 확인한 것: `pnpm dist` → `dist/Claude Pet Setup.exe`(116MB) 생성. 설치본 hook을 임시 폴더로 직접 실행 → exit 0, state.json 정상 기록
- 테스트: 18파일 231개 통과 (isConnected 3, menu 1 추가)
- pnpm verify: 통과
- 사람이 확인할 것 (Windows):
  - [ ] **먼저 개발용 펫(`pnpm dev`)을 끄기** — 앱 이름이 같아서 하나만 실행됨
  - [ ] `dist/Claude Pet Setup.exe` 설치 → 실행 → 펫이 뜸 (서명 없어서 SmartScreen 경고 → "추가 정보 > 실행")
  - [ ] 메뉴 `설정 > Claude Code 연결` 체크 → 안내창 → Claude Code 다시 켜고 작업 → 펫 반응
    (지금 dev 경로로 연결돼 있어서 처음엔 체크 해제 상태로 보이는 게 정상. 체크하면 설치본 경로로 바뀜)
  - [ ] 다시 체크 해제 → hooks 제거, statusLine 그대로
  - [ ] `컴퓨터 켜면 자동 실행` 체크 → 재로그인 후 펫이 뜸
  - [ ] 알림 앱 이름이 "Claude Pet"으로 보임
  - [ ] 개발로 돌아갈 때: 설치본 메뉴에서 연결 해제 후 `pnpm run setup` (또는 그냥 `pnpm run setup` — 펫 hook은 하나만 남음)
- 사람이 확인할 것 (macOS, Mac에서):
  - [ ] `pnpm install && pnpm dist` → `dist/Claude Pet.dmg` (아이콘은 기본 Electron 아이콘)
  - [ ] 서명 안 된 앱이라 처음 열 때 우클릭 > 열기 필요
  - [ ] Dock 아이콘 없이 메뉴 막대에만 보임, Claude Code 연결·자동 실행 동작
- 다음 단계 전에 알아둘 것:
  - macOS 아이콘: `resources/icon.png`가 128px라 dmg 아이콘으로 못 씀(512px 이상 필요). 큰 아이콘이 생기면 `mac.icon` 추가
  - 앱을 지우기 전에 메뉴에서 연결 해제를 안 하면 hook이 없는 파일을 가리킴 (Claude Code에 hook 오류 표시). 제거 프로그램에서 자동 정리는 안 함
  - hook은 `node` 명령으로 실행됨 → node가 없는 컴퓨터(claude 네이티브 설치만 한 경우)에서는 동작 안 함

## Phase 5 — 알림 (2026-12-04)

- 상태: 완료 (사람 확인 대기)
- 한 일:
  - `main/notify.ts`: `decideNotify`(순수: waiting은 항상, Stop은 30초 이상 걸렸거나 시스템 유휴 30초 이상일 때만, 세션별 시작 시각) + `notifyState`(Electron `Notification`, 소리 있음, 클릭 → 펫 보이기)
  - `index.ts`: Windows `app.setAppUserModelId(process.execPath)` (v1과 같음), 새 상태마다 `notifyState`
- v1과 다른 점 (의도):
  - 걸린 시간을 `Math.round` 대신 `Math.floor`로 계산 → SPEC "1분 미만이면 `결과 확인해 보세요`"와 맞춤 (v1은 40초를 "1분"으로 표시)
  - 알림 설정이 꺼져 있어도 요청 시작 시각은 기록 → 작업 중간에 켜도 시간이 맞음
- 테스트: 18파일 227개 통과 (notify 10 추가)
- pnpm verify: 통과
- 사람이 확인할 것 (Windows):
  - [ ] Claude Code에서 30초 넘게 걸리는 작업 → 끝나면 `✓ 작업 끝 · <프로젝트>` 알림 + 소리
  - [ ] 짧은 작업인데 30초 이상 마우스/키보드 안 만졌으면 알림, 만지고 있었으면 알림 없음
  - [ ] 허락이 필요한 작업 → `? 확인 필요 · <프로젝트>` 알림
  - [ ] 알림 클릭 → 숨겨진 펫이 보임
  - [ ] 메뉴 `설정 > 끝나거나 허락 필요하면 알림` 끄면 알림 없음
- 사람이 확인할 것 (macOS):
  - [ ] 처음 알림 때 시스템 알림 권한 요청이 뜨는지, 허용 후 알림 + 소리
  - [ ] `pnpm dev`에서는 알림 앱 이름이 "Electron"으로 보일 수 있음 (설치 파일에서는 Claude Pet)
- 다음 단계 전에 알아둘 것: Windows 알림 ID가 `process.execPath`라서 설치 파일(Phase 6)에서는 electron-builder `appId`와 맞춰야 알림 이름/아이콘이 제대로 나옴

## Phase 4 — 채팅 창 (2026-12-04)

- 상태: 완료 (사람 확인 대기)
- 한 일:
  - main: `chatWindow.ts`(ARCH에 없던 파일: 채팅 창 생성·크기/위치 저장·Code 탭 따라가기), `transcript.ts`(대화 파일 꼬리 읽기·파싱·세션 목록), `ask.ts`(`claude -p` 실행, 질문은 stdin으로만, 취소, 앱/웹 열기, PATH 보정)
  - renderer/chat: `index.html`, `chat.css`(캐릭터별 테마 6종), `markdown.ts`(이스케이프 후 코드블록/`코드`/굵게), `main.ts`(Claude/Code 탭)
  - 펫 메뉴 `질문하기`, `Claude 새 채팅 열기`, 더블클릭, 전체 초기화(채팅창 포함) 연결
- v1과 다른 점 (의도):
  - Code 탭 `새 대화`: v1은 눌러도 화면에 변화가 없어서 동작하지 않는 것처럼 보였음 → 대화를 다시 불러온 뒤 안내 문구 표시 (SPEC 5-4에 추가)
  - **모든 UI·CLI 문구를 반말에서 존댓말로 변경** (사람 요청). SPEC 표, 테스트, CLAUDE.md `문구` 규칙도 같이 수정. "~중", "완료" 같은 명사형 문구는 그대로 둠
- 테스트: 17파일 217개 통과 (markdown, transcript, ask 추가)
- pnpm verify: 통과
- 사람이 확인할 것 (Windows):
  - [ ] 더블클릭 / 메뉴 `질문하기` → 채팅 창 열림, Esc로 닫힘
  - [ ] Claude 탭에서 실제 질문 → `<이름>가 생각 중...` → 답변 + 비용 표시, 펫이 thinking → done
  - [ ] Code 탭: 터미널 claude 대화가 실시간으로 따라옴, 드롭다운으로 다른 대화 선택
  - [ ] Code 탭에서 질문 → 터미널 대화 맥락을 알고 답함 (터미널 원래 대화는 바뀌지 않음)
  - [ ] 양쪽 탭 `새 대화` (Code 탭은 안내 문구가 나오는지), 답변 중 `취소`
  - [ ] `앱으로 ↗` → Claude 앱(없으면 웹)에 질문이 채워져서 열림
  - [ ] 캐릭터 6종 테마에서 글자가 다 잘 읽히는지 (드롭다운 펼친 목록 포함)
  - [ ] 채팅 창 크기·위치 바꾸고 껐다 켜면 유지, `초기화` 누르면 처음으로
  - [ ] 바뀐 존댓말 문구가 어색한 곳 (말풍선·혼잣말·채팅 안내)
- 사람이 확인할 것 (macOS):
  - [ ] Finder/Dock에서 띄웠을 때도 `claude` 명령을 찾는지 (nvm으로 설치한 node면 PATH 문제 가능)
  - [ ] 답변 중 `취소` → claude 프로세스가 실제로 끝나는지
  - [ ] `앱으로 ↗` → `claude://` 로 데스크톱 앱이 열리는지
- 다음 단계 전에 알아둘 것: SPEC 6장 알림 문구도 존댓말로 바꿔 둠 (`n분 걸렸어요. 결과 확인해 보세요`)

## 도구 변경: ESLint + Prettier → Biome (2026-12-04, 사람 요청)
- `@biomejs/biome` 2.6 (버전 고정), `biome.json`: 2칸 들여쓰기, 작은따옴표, 120자. `lint` = `biome check .`, `format` = `biome check --write .`
- 끈 규칙: CSS `noDescendingSpecificity`, `noImportantStyles` (v1 CSS가 `!important`로 상태를 덮어쓰는 구조), `skins/**`의 `noSvgWithoutTitle` (바깥 `<svg>`는 잘라서 씀)
- **마크다운은 Biome 대상에서 뺌**: Biome 2.6이 `.md`도 포맷해서 SPEC/PLAN/ARCHITECTURE/CLAUDE/START의 표 정렬·빈 줄을 바꿨음
  → `~/Downloads/claude-pet-harness.zip` 원본으로 되돌림 (내용 변화는 없었음, 확인 후 복원)
- `.claude/hooks/format.cjs`, `.vscode/settings.json`·`extensions.json`, CLAUDE.md 기술 스택, START.md, PLAN Phase 0 줄 수정
- pnpm verify: 통과

## Phase 3 — 펫 창 (2026-12-04)

- 상태: 완료 (사람 확인 대기)
- 한 일:
  - `shared/types.ts`: `CHARACTER_NAMES`, `IncomingState`, `PetSettings`, `IPC` 채널 상수, `PetApi`
  - 렌더러 순수 모듈: `label.ts`(track / labelFor / isStale), `chatter.ts`(대사 목록·시간대·랜덤 주입), `season.ts`
  - `skins/*.svg` 6종 + `face.svg`(얼굴·소품·모자·리액션·땀·반짝이). 각 스킨 파일에 자기 그라데이션 포함.
    `?raw`로 불러서 `#squash`에 넣음. 몸통 밖에 있어야 하는 영혼·로켓·zzz는 `index.html`에 남김
  - `pet.css`: v1 `style.css`에서 펫 부분만. 채팅 패널, 크기 조절 그립, 안 쓰는 `.ears/.acc-float/.tail/.resume-btn/.divider` 제거
  - `renderer/pet/main.ts`: 상태·타이머, 드래그/클릭/더블클릭/우클릭/휠/숨기기, 캐릭터, 혼잣말, 리액션+꽃가루, 시즌
  - preload: `petApi` 하나만 (`IPC` 상수 사용)
  - main: `config.ts`(ARCH에 없던 파일: main 전체가 쓰는 설정 객체), `petWindow.ts`, `menu.ts`(순수 템플릿), `tray.ts`, `commands.ts`, `ipc.ts`, `index.ts`
- v1과 다른 점 (의도):
  - 드래그 중 `setPosition` 대신 크기 고정 `setBounds` (배율 있는 화면에서 투명 창이 커지는 Electron 문제 예방)
  - 트레이: `setContextMenu`를 쓰지 않고 오른쪽 클릭 때마다 새 메뉴를 띄움. macOS에서 왼쪽 클릭에 메뉴가 열리던 것 방지 → 두 OS 모두 왼쪽 클릭 = 숨기기/보이기
- 아직 연결 안 한 것 (Phase 4): 메뉴 `질문하기`, `Claude 새 채팅 열기`, 더블클릭 → 지금은 아무 동작 없음. 전체 초기화의 채팅창 부분
- 테스트: 14파일 174개 통과 (label 9, chatter 19, season 10, menu 6 추가)
- pnpm verify: 통과
- 직접 확인한 것: Windows에서 `pnpm dev` + working 상태 기록 → 코딱이(저장된 캐릭터) + 산타 모자(12월) + 야근 머리띠 + 땀 + 말풍선 `...` 정상 표시 (스크린샷)
- 사람이 확인할 것 (Windows):
  - [ ] `pnpm dev` 띄우고 다른 터미널에서 `pnpm run demo` → 10단계가 3.5초 간격으로 바뀜 (말풍선 색, 배지 `?`/`!`, 얼굴)
  - [ ] 드래그로 이동 → 껐다 켜도 그 자리
  - [ ] 휠로 크기 변경 (발 위치 고정), 메뉴 `크기:` 라디오도 같이 바뀌는지
  - [ ] 마우스 올리면 왼쪽 위 `–` → 누르면 숨김
  - [ ] `Ctrl+Alt+M` 숨기기/보이기, 트레이 왼쪽 클릭 숨기기/보이기, 트레이 오른쪽 클릭 메뉴
  - [ ] 우클릭 메뉴: 캐릭터 6종 변경(`안녕! 나는 …야`), 설정 체크(소품/리액션/시즌/혼잣말 끄면 바로 반영), 항상 위, 전체 초기화, 종료
  - [ ] 클릭 쓰다듬기 (눌림 + 대사), 자는 중 클릭 → 깨우기 대사
  - [ ] `pnpm run hide` / `show` / `toggle` / `reset`
  - [ ] Claude Code에서 실제 작업 → `rm -rf` 같은 명령이나 테스트 실행 시 리액션
  - [ ] 두 번째 `pnpm dev` 실행 시 새 창 없이 기존 펫이 보임
- 사람이 확인할 것 (macOS — 아직 한 번도 실행 안 해봄):
  - [ ] `pnpm install` (electron 바이너리 다운로드) → `pnpm verify` 통과
  - [ ] `pnpm dev` → Dock 아이콘 없음, 펫이 오른쪽 아래에 뜸, 배경 투명·그림자 없음
  - [ ] 다른 앱 전체화면 위에도, 다른 Space로 옮겨도 펫이 보임
  - [ ] 메뉴 막대 아이콘: 왼쪽 클릭 숨기기/보이기, 오른쪽(또는 Ctrl+클릭) 메뉴. 아이콘이 너무 작거나 흐리면 알려주기
  - [ ] `Cmd+Option+M` 숨기기/보이기 (macOS 기본 "모든 창 최소화" 단축키와 겹치는지 확인)
  - [ ] 드래그·휠·클릭이 Windows와 같게 동작
  - [ ] `pnpm run setup` → Claude Code에서 질문 → 펫 반응. 안 되면 `pnpm run check`의 [4] node 확인
        (nvm 등으로 node를 설치했으면 Dock에서 켠 VS Code는 PATH에 node가 없을 수 있음)
- 다음 단계 전에 알아둘 것:
  - dev 실행도 실제 `~/.claude-pet/config.json`을 v1과 같이 씀 (같은 키라 문제 없음). 저장된 위치/크기/캐릭터가 그대로 적용됨
  - 백그라운드로 띄운 dev 앱은 이번 확인 후 종료함

## Phase 2 — installer (2026-12-04)

- 상태: 완료
- 실제 설정 설치 (사람 승인 후 실행): `pnpm run setup` → 백업 `~/.claude/settings.json.bak-2026-12-04T11-49-47-495Z`.
  설치 후 hook 9개 모두 `node "D:/claude-pet-v2/out/hook/index.cjs"`, v1 hook 없음, statusLine 그대로.
  `pnpm run check`: [1] 설정 파일 ✔ [2] 이벤트 9개 + hook 파일 ✔ [3] hook 실행 → state.json ✔ [4] node v24.22.1 ✔ → "설정은 모두 정상!"
- 한 일:
  - `installer/settings.ts` (순수): `applyHooks`, `restoreStatusLine`, `isPetHook`, `hookCommand`, `EVENTS`(9개)
  - `installer/install.ts`: `installHooks({remove, hookPath, now})` 라이브러리 + 직접 실행하면 CLI. Phase 6 메뉴에서도 이 함수를 씀
  - `installer/check.ts`, `scripts/demo.ts`, `scripts/command.ts`(모르는 명령은 거부)
  - `setup`, `check`는 먼저 `build:hook` 실행 → hook 파일 없이 등록되는 일 없음
  - ESLint: `ignoreRestSiblings`, `^_` 인자 허용
- v1과 다른 점 (의도):
  - 펫 hook 판별: `/claude[-_ ]?pet/i` + `hook` → 설치 앱 경로(`Claude Pet/...`)도 잡음 (Phase 6 대비)
  - v1은 정리할 때 `hooks` 배열이 없는 남의 그룹도 지웠음 → v2는 펫 hook이 들어 있던 그룹만 손댐
  - settings.json이 객체가 아니면(배열 등) 깨진 JSON처럼 거부
- 테스트: 10파일 133개 통과 (installer 23개: 9개 이벤트/matcher, 멱등, 다른 hook 유지, v1 교체, remove 후 hooks 키 삭제, 깨진 JSON 무변경, 백업 생성, statusLine 3가지)
- pnpm verify: 통과
- 임시 폴더에서 CLI 실행 확인: setup(v1 hook 교체) → check(9개, hook 실행 OK) → remove(다른 설정 유지) / hide / demo
- 실제 `~/.claude/settings.json` 현재 상태 (읽기만 함): v1 hook 9개(`D:/claude-pet/hook.js`), statusLine은 사용자 것(`~/.claude/statusline.js`) → 펫 것이 아니라 건드리지 않음
- 사람이 확인할 것:
  - [x] 실제 설정에 `pnpm run setup` 실행 (승인받고 실행함)
  - [ ] 실행했다면 Claude Code 재시작 후 `/hooks`에서 `claude-pet-v2/out/hook/index.cjs` 보이는지
- 다음 단계 전에 알아둘 것:
  - v2 hook은 `out/hook/index.cjs`를 가리킴. `out/`을 지우면 hook이 사라짐 → `pnpm run setup`(빌드 포함) 다시 하면 됨
  - v1으로 되돌리려면 **먼저 여기서 `pnpm run remove`** 후 `D:/claude-pet`에서 setup
    (v1 installer는 `hook\.js`만 찾아서 v2의 `index.cjs`를 못 지움 → 순서 바꾸면 중복 등록)

## Phase 1 — shared + hook (2026-12-04)

- 상태: 완료
- 한 일:
  - `shared/paths.ts`: `CLAUDE_PET_HOME` / `CLAUDE_CONFIG_DIR`를 호출 때마다 읽음 (테스트에서 임시 폴더로 바꿀 수 있음)
  - `shared/types.ts`(PetState, Reaction, SessionInfo, Config, CHARACTER_IDS), `files.ts`(readJson / writeJsonAtomic), `config.ts`(기본값, 타입 틀린 값 버림, 캐릭터 → tofu, petScale 0.4~1.4)
  - `hook/messages.ts`, `reactions.ts`, `decide.ts`(decide + buildState, 순수), `sessions.ts`(updateSessions 순수 + recordSession), `index.ts`(stdin → 기록)
  - v1 `hook.js`와 문구·정규식·자르기 규칙 동일 (argv 이벤트 이름 대체도 유지)
  - 루트 `tsconfig.json`이 base를 상속 → esbuild / tsx도 `@shared` 별칭을 읽음
  - `tsconfig.web.json`은 `src/shared/types.ts`만 포함 (나머지 shared는 node 전용)
  - smoke 테스트 삭제 (실제 테스트로 대체)
- 테스트: 8파일 110개, 전부 통과
  - SPEC 3-3 모든 행, 3-4 도구별 진행/완료 문구 (`D:\a\b.gd` → `b.gd`), 3-5 리액션 전부, 28자 자르기, 끝 `:` 제거
  - `cli.test.ts`: 실제 hook 엔트리를 임시 HOME에서 실행 → 출력 없음·exit 0, state/sessions 기록, `CLAUDE_PET_ASK`면 안 씀, 깨진 입력 무시
  - sessions 15개 유지·`ended`, writeJsonAtomic(폴더 생성, 임시 파일 안 남음), config 보정
- pnpm verify: 통과
- 빌드된 hook 확인: `echo '{"hook_event_name":"Stop",...}' | CLAUDE_PET_HOME=<임시> node out/hook/index.cjs` → state.json, sessions.json 생성, 출력 없음, ~130ms
- 사람이 확인할 것: 없음 (이 단계는 실제 설정을 건드리지 않음)
- 다음 단계 전에 알아둘 것:
  - Git Bash에서 `echo`로 hook을 시험할 때 `"D:\\dev"`의 `\\`가 셸에서 하나로 줄어 깨진 JSON이 됨 → hook은 설계대로 무시. 수동 시험은 `/` 경로로
  - state.json 필드 순서는 v1과 다름 (내용은 같음)

## Phase 0 — 프로젝트 뼈대 (2026-12-04)

- 상태: 완료
- 한 일:
  - pnpm + electron-vite 6 + Electron 45 + TypeScript 6.0(strict). TS 7은 typescript-eslint가 미지원이라 `~6.0` 고정
  - `tsconfig.node.json`(main/preload/shared/hook/installer/scripts/tests) / `tsconfig.web.json`(renderer), `@shared` 별칭
  - 렌더러 엔트리 `pet`, `chat` (CSP 포함), preload는 빈 `petApi`만 노출
  - hook: `src/hook/index.ts` → esbuild로 `out/hook/index.cjs` (stdin 비우고 출력 없이 exit 0, 2.5초 상한)
  - ESLint flat(`eslint.config.mjs`, typescript-eslint strict + prettier), Prettier, Vitest(`vitest.config.mts`)
  - 설정 파일은 `.mts/.mjs` (package.json에 `type: module` 없이 ESM 경고 제거)
  - `pnpm-workspace.yaml`에 `allowBuilds`(electron, esbuild) — pnpm 12가 설치 스크립트를 기본 차단함
  - `productName: "Claude Pet"` → userData가 `%APPDATA%\Claude Pet`으로 v1(`claude-pet`)과 분리됨 (같이 쓰면 캐시 잠금 에러)
  - `resources/icon.png`, `icon.ico` 복사
  - scripts 전부 등록. `setup/remove/check/demo/show/hide/toggle/reset`은 tsx로 실행하며 파일은 Phase 1~2에서 생김. `dist`는 Phase 6에서 electron-builder 설치 후 동작
- 테스트: 1개 (smoke), 통과
- pnpm verify: 통과 (경고 없음)
- hook: `node out/hook/index.cjs < /dev/null` → 출력 없음, exit 0 확인
- 사람이 확인할 것:
  - [ ] `pnpm dev` → 화면에 테두리 없는 투명 창(200×220)이 뜨고 아무것도 안 보이는지 (작업 표시줄에도 없음, 종료는 터미널 Ctrl+C)
- 다음 단계 전에 알아둘 것:
  - git 저장소 아직 없음. 단계별 커밋하려면 `git init` 필요
  - **Phase 4 메모 — Code 탭 `새 대화`가 안 되는 것처럼 보이는 v1 버그**: `reference/chat.js:32-39`에서 Code 탭이면 fork 세션 초기화 + `loadTerm()` 후 바로 return.
    초기화는 되지만 안내가 없고, 다시 불러온 화면이 이전과 같은 터미널 대화라 아무 변화가 없어 보임 (펫 답변 말풍선만 사라짐).
    v2에서는 다시 불러온 뒤 Code 탭에도 `새 대화 시작!` 안내를 붙이는 방향 (SPEC 5-4 보완 필요, Phase 4 시작 때 확인)

## 시작 전

- 상태: Phase 0 시작 전
- v1 코드는 `reference/`에 있음 (Windows `D:/claude-pet`에서 실제로 쓰던 버전)
- v1이 설치한 hook이 `~/.claude/settings.json`에 있을 수 있음 → Phase 2 setup이 교체함
- v1과 v2를 동시에 켜면 같은 `~/.claude-pet/`를 써서 둘 다 반응함. v2 확인할 땐 v1 펫을 끄기
