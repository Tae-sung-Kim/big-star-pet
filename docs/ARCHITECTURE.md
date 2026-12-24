# 설계 (ARCHITECTURE)

## 폴더 구조
```
big-star-pet/
├─ CLAUDE.md
├─ docs/                      SPEC / ARCHITECTURE / PLAN / PROGRESS
├─ reference/                 v1 코드 (수정 금지, 참고만)
├─ src/
│  ├─ shared/                 main, hook, 스크립트가 같이 쓰는 순수 로직 (Electron import 금지)
│  │  ├─ paths.ts             ~/.big-star-pet, ~/.claude 경로 (BIG_STAR_PET_HOME, CLAUDE_CONFIG_DIR 지원)
│  │  ├─ types.ts             PetState, Reaction, Config, SessionInfo, TranscriptItem, IPC 타입
│  │  ├─ files.ts             readJson / writeJsonAtomic
│  │  ├─ states.ts            상태 신호 줄 세우기 (hook이 넣고 main이 순서대로 꺼냄)
│  │  ├─ requests.ts          허락 요청/답 파일 (hook과 main이 같이 씀)
│  │  └─ config.ts            기본값, 로드/저장, 값 보정
│  ├─ hook/
│  │  ├─ decide.ts            이벤트 → [state, message, reaction] (순수 함수)
│  │  ├─ messages.ts          도구별 문구, 알림 문구, 자르기
│  │  ├─ reactions.ts         명령 → 리액션 판단 (정규식)
│  │  ├─ sessions.ts          sessions.json 갱신
│  │  ├─ permission.ts        PermissionRequest: 펫의 답 기다리기, 결정 JSON
│  │  ├─ explain.ts           허락 요청 → 쉬운 설명 (순수 함수)
│  │  └─ index.ts             stdin 읽기 → 기록 (CLI 진입점, 출력 없음)
│  ├─ installer/
│  │  ├─ settings.ts          settings.json 병합/제거/statusLine 복원 (순수 함수: 입력 객체 → 출력 객체)
│  │  ├─ install.ts           파일 백업·쓰기 (setup/remove CLI)
│  │  └─ check.ts             연결 검사 CLI
│  ├─ main/
│  │  ├─ index.ts             앱 시작, 단일 인스턴스, PATH 보강, 폴링 루프
│  │  ├─ config.ts            main 전체가 쓰는 설정 객체 + 저장
│  │  ├─ hooks.ts             메뉴의 Claude Code 연결(hooks 설치/제거), 자동 실행
│  │  ├─ petWindow.ts         펫 창 생성, 크기/위치, 드래그, 휠 크기
│  │  ├─ chatWindow.ts        채팅창 생성, 위치/크기 저장, 열기/닫기, 초기화
│  │  ├─ menu.ts              우클릭/트레이 메뉴 (buildMenu는 config → 템플릿 순수 함수로)
│  │  ├─ tray.ts              트레이, 전역 단축키
│  │  ├─ notify.ts            알림 판단(순수 함수) + 표시
│  │  ├─ ask.ts               claude -p 실행 (인자 만들기는 순수 함수)
│  │  ├─ transcript.ts        대화 목록/꼬리 읽기/따라가기 (fs만 사용, 테스트 가능하게)
│  │  ├─ changes.ts           git 변경 목록·diff (읽기만)
│  │  ├─ commit.ts            커밋, push, 메시지 초안
│  │  ├─ offer.ts             커밋 카드를 언제 띄울지
│  │  ├─ overview.ts          작업 목록 상태
│  │  ├─ commands.ts          command.json 처리
│  │  └─ ipc.ts               IPC 핸들러 등록 (채널 이름은 shared/types.ts의 상수)
│  ├─ preload/
│  │  └─ index.ts             contextBridge로 `petApi` 하나만 노출
│  └─ renderer/
│     ├─ pet/
│     │  ├─ index.html
│     │  ├─ main.ts           상태 적용, 클릭/드래그/휠, 리액션, 시즌, 혼잣말 타이머
│     │  ├─ offer.ts          커밋 카드 화면
│     │  ├─ label.ts          [프로젝트] / n분째 / n분 걸림 계산 (순수 함수)
│     │  ├─ chatter.ts        혼잣말 목록 + 시간대 선택 (순수 함수, 시간 주입)
│     │  ├─ josa.ts              받침에 맞는 조사 (이에요/예요, 이/가)
│     │  ├─ season.ts         날짜 → 코스튬 (순수 함수)
│     │  ├─ skins/            tofu.svg, potato.svg, mug.svg, booger.svg, poop.svg, sock.svg (+ 공통 face.svg)
│     │  └─ pet.css
│     └─ chat/
│        ├─ index.html
│        ├─ main.ts           질문, 터미널 대화 목록/표시, 앱으로
│        ├─ markdown.ts       가벼운 마크다운 (순수 함수, 이스케이프 필수)
│        └─ chat.css         캐릭터별 테마 변수
├─ scripts/                   demo.ts, command.ts (show/hide/toggle/reset)
├─ tests/                     *.test.ts (Vitest)
├─ resources/                 icon.png(512px), icon.ico, tray*.png(트레이용, 배율별)
├─ electron.vite.config.ts
├─ electron-builder.yml
└─ package.json
```

## 프로세스와 데이터 흐름
```
[Claude Code] --stdin JSON--> [hook (node, out/hook/index.cjs)]
                                   └─ write ~/.big-star-pet/events/*.json, state.json, sessions.json
[main] -- 250ms poll --> events/ / requests/ / command.json
       -- send 'state' --> [pet renderer]
       -- maybeNotify --> OS 알림
[hook PermissionRequest] -- requests/<id>.json --> [main] --> [pet 카드] --> <id>.answer --> [hook] --stdout--> [Claude Code]
[chat renderer] --invoke 'ask'--> [main] --spawn claude -p (stdin)--> JSON --> 'ask' 결과
[chat renderer] --invoke 'term-open'--> [main/transcript] --'term-append' (500ms)--> [chat renderer]
[chat renderer] --send 'pet-state'--> [main] --'state' (local:true)--> [pet renderer]
```

## IPC 채널 (shared/types.ts에 상수로)
| 채널 | 방향 | 형식 | 용도 |
|---|---|---|---|
| `state` | main → pet | PetState (+local) | 상태 표시 |
| `character` | main → pet, chat | `{id, name}` | 캐릭터·이름 변경 |
| `set-name` | chat → main | name | 펫 이름 바꾸기 (빈 값 = 원래 이름) |
| `settings` | main → pet | `{fun, chatter, reactions, season}` | 설정 반영 |
| `requests` | main → pet | PermissionCard[] | 허락 카드 |
| `answer-request` | pet → main | id, allow\|deny | 허용/거절 |
| `dismiss-request` | pet → main | id | 답하지 않고 카드 닫기 |
| `offers` | main → pet | CommitOffer[] | 커밋 카드 |
| `dismiss-offer` | pet → main | 세션 id | 커밋 카드 닫기 |
| `open-chat` / `close-chat` | main → chat | open: `{panel?, id?}` 바로 보여줄 화면과 대화 | 채팅창 열림/닫힘 |
| `term-append` | main → chat | `{id, items}` | 새 대화 항목 |
| `term-reload` | main → chat | – | 다시 불러오기 |
| `drag-start` / `drag-end` | pet → main | – | 드래그 |
| `pet-scale-step` | pet → main | +1 / -1 | 휠 크기 |
| `menu` / `hide` | pet → main | – | 메뉴, 숨기기 |
| `chat-open` / `chat-close` | pet·chat → main | open: panel?, id? | 채팅창 열고 닫기 |
| `reset-all` | chat → main | – | 전체 초기화 |
| `pet-state` | chat → main | state, message | 질문 중 펫 반응 |
| `ask` (invoke) | chat → main | `(q, {forkFrom?})` → `{ok, text?, cost?, error?}` | 질문 |
| `ask-cancel` | chat → main | – | 취소 |
| `next` | main → chat | NextInfo | 예약한 지시와 작업 중 여부 |
| `next-set` (invoke) | chat → main | id, 글 (빈 값 = 취소) | 다음 지시 예약 |
| `pick-folder` (invoke) | chat → main | – | 폴더 고르기 창 |
| `work-start` / `work-send` (invoke) | chat → main | 폴더, 글 / id, 글 | 펫에서 작업 시작 / 이어서 |
| `work-stop` | chat → main | id | 작업 멈추기 |
| `work-end` | main → chat | WorkEnd | 작업 끝, 실패 이유 |
| `commit-message` / `commit` (invoke) | pet·chat → main | id, 파일들(, 메시지) | 커밋 메시지 초안 / 커밋 |
| `push` (invoke) | pet·chat → main | id | 물어보고 올리기 (null = 취소) |
| `overview` (invoke) / `overview-changed` | 양쪽 | – | 작업 목록 / 바뀌었음 |
| `changes` / `file-diff` (invoke) | chat → main | id / id, 파일 | 커밋 안 된 변경 목록 / 한 파일의 diff |
| `term-open` (invoke) | chat → main | id\|'auto' | 대화 목록 + 열기 |
| `term-close` | chat → main | – | 따라가기 중지 |
| `open-general` (invoke) | chat → main | q | 질문을 클립보드로 + 앱/웹 새 채팅 열기 |
| `copy` | chat → main | text | 클립보드 |

v1의 `ask-folder`, `chat-reset-position`은 쓰지 않는다.

## 설계 원칙
- **순수 함수 + 얇은 껍데기**: 판단 로직(decide, reactions, settings 병합, label, chatter, season, markdown, transcript 파싱,
  notify 판단, ask 인자 만들기, menu 템플릿)은 순수 함수로 만들고 테스트한다. Electron/fs 호출은 바깥 껍데기에만.
- 시간·랜덤·환경은 인자로 주입해서 테스트에서 고정할 수 있게 한다 (`now`, `rand`, `platform`).
- shared/hook은 Electron을 import하지 않는다 (hook이 node로 빨리 실행돼야 함).
- 렌더러 두 개는 서로 직접 통신하지 않고 항상 main을 거친다.
- 설정 키 추가는 `shared/config.ts` 한 곳에서.

## 빌드 산출물
- `out/main`, `out/preload`, `out/renderer/{pet,chat}` — electron-vite
- `out/hook/index.cjs` — 의존성 없는 단일 파일 (esbuild 또는 electron-vite 추가 엔트리). node 18+에서 실행.
- 설치 파일: `dist/` — electron-builder. `out/hook/**`는 `asarUnpack`.
