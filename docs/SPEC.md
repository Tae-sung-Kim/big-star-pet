# 기능 명세 (SPEC)

v1(`reference/`)에서 실제로 동작을 확인한 내용을 정리한 문서다. **동작의 기준**이다.
숫자·문구는 그대로 쓴다. 바꾸고 싶으면 사람에게 먼저 묻는다.

---

## 1. 전체 구조

```
Claude Code ──hook(node)──▶ ~/.big-star-pet/state.json ──(250ms 폴링)──▶ Electron main ──IPC──▶ 펫 창 / 채팅창
            └─ 대화 기록 ~/.claude/projects/**/*.jsonl ──(500ms 꼬리 읽기)──▶ main ──IPC──▶ 채팅창 Code 탭
채팅창 질문 ──IPC──▶ main ──spawn `claude -p` (질문은 stdin)──▶ 답변 JSON
```

- 앱은 Windows / macOS 둘 다 지원한다.
- 상태 반응은 **Claude Code에서만** 동작한다 (터미널 CLI, VS Code 확장, 데스크톱 앱의 Code). claude.ai 웹/앱 채팅은 대상이 아니다.

## 2. 데이터 폴더와 파일

기본 위치: `~/.big-star-pet/` (테스트에서는 `BIG_STAR_PET_HOME`으로 바꿈)

| 파일 | 쓰는 쪽 | 내용 |
|---|---|---|
| `events/<ts>-<pid>.json` | hook | 상태 신호 1건 (state.json과 같은 형식). main이 순서대로 읽고 지움. 펫이 꺼져 있으면 안 씀 |
| `state.json` | hook | 마지막 상태 1건, 앱을 켤 때 첫 상태로 사용 (아래 형식). 임시 파일에 쓰고 rename (원자적) |
| `sessions.json` | hook | 세션별 대화 파일 위치. 최근 15개만 유지 |
| `pet-sessions.json` | main | 펫이 만든 대화 ID 목록(최대 200). Code 탭 목록에서 숨김 |
| `config.json` | main | 앱 설정 (아래) |
| `requests/<id>.json`, `<id>.answer` | hook / main | 답을 기다리는 허락 요청 1건 / 펫에서 누른 답 (3-6). 끝나면 삭제 |
| `work-sessions.json` | main | 펫에서 시작한 작업의 대화 ID (최대 200, 5-9) |
| `next/<세션>.json` | main | 터미널 작업이 끝나면 이어서 시킬 지시 (5-8). hook이 꺼내면서 삭제, 앱 시작 때 비움 |
| `app.pid` | main | 실행 중인 펫의 pid. 종료할 때 삭제 |
| `command.json` | CLI 스크립트 | `{cmd, ts}` — show / hide / toggle / reset |

### state.json
```ts
interface PetState {
  state: 'idle' | 'thinking' | 'working' | 'done' | 'waiting' | 'error' | 'sleep';
  message: string;          // 말풍선 문구
  event: string;            // hook_event_name
  tool: string;             // tool_name (없으면 '')
  project: string;          // cwd 마지막 폴더 이름
  session: string;          // session_id
  reaction: '' | 'confetti' | 'cheer' | 'rocket' | 'despair' | 'scream' | 'faint';
  ts: number;               // Date.now()
}
```

### sessions.json
`{ [sessionId]: { transcript, project, cwd, ts, ended } }` — `ended`는 SessionEnd에서 true.

### config.json (기본값)
```ts
{
  x: null, y: null,               // 펫 창 위치
  petScale: 0.75,                 // 0.4 ~ 1.4
  character: 'tofu',
  petName: '',                    // 빈 값 = 캐릭터 이름. 한 줄, 최대 12자
  alwaysOnTop: true, popOnAlert: true,
  fun: true, chatter: true, notify: true, reactions: true, season: true,
  chatX: null, chatY: null, chatW: 380, chatH: 560,
}
```
- 저장된 캐릭터가 목록에 없으면 `tofu`로 바꾼다.
- 숨김 여부는 저장하지 않는다. **항상 보이게** 시작한다.

---

## 3. Hook

### 3-1. 설치 (install-hooks)
- 대상: `~/.claude/settings.json` (테스트: `CLAUDE_CONFIG_DIR`)
- 등록 이벤트: `SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, PostToolUseFailure, PermissionRequest, Notification, Stop, SubagentStop, PreCompact, SessionEnd`
  (이 11개만. 모르는 이벤트 키를 넣으면 Claude Code가 설정을 거부할 수 있음)
- 각 그룹: `{ hooks: [{ type: 'command', command: 'node "<hook 절대경로, / 구분>"', timeout: 5 }] }` (`PermissionRequest`만 `timeout: 310`)
  `PreToolUse`, `PostToolUse`, `PostToolUseFailure`만 `matcher: '*'`
- 바꾸기 전에 `settings.json.bak-<ISO시간>` 백업
- **멱등**: 기존 펫 hook(명령에 `big-star-pet` 또는 예전 이름 `claude-pet`과 `hook` 포함)을 먼저 지우고 다시 넣는다. 다른 hook은 그대로.
- settings.json이 깨진 JSON이면 아무것도 바꾸지 않고 에러 종료.
- `--remove`: 펫 hook만 제거. hooks가 비면 `hooks` 키 삭제.
- **statusLine**: 절대 추가/변경하지 않는다. 단, 현재 statusLine 명령에 펫 이름이 들어 있으면(v1이 바꿔놓은 것)
  가장 오래된 백업부터 찾아서 펫 것이 아닌 statusLine을 복원하고, 없으면 statusLine 키를 지운다.
- 끝나면 "이미 켜져 있는 Claude Code는 껐다 켜야 적용" 안내.

### 3-2. hook 실행
- stdin JSON을 읽어 `decide()` → events/ + state.json 기록 → sessions.json 갱신.
- 환경 변수 `BIG_STAR_PET_ASK`가 있으면 **바로 exit 0** (펫이 직접 띄운 `claude -p`는 무시).
- 출력 없음, 항상 exit 0, 3초 타임아웃 (`setTimeout(exit, 3000).unref()`). 예외: `PermissionRequest` (3-6).
- `decide()`는 순수 함수로 만들고 아래 표 전체를 단위 테스트한다.

### 3-3. 이벤트 → 상태
| 이벤트 | 상태 | 문구 |
|---|---|---|
| SessionStart (source=startup) | idle | `새 세션 시작, 준비 완료` |
| SessionStart (resume/continue) | idle | `이전 대화 이어서 시작` |
| SessionStart (clear) | idle | `대화 비우고 새로 시작` |
| SessionStart (compact) | idle | `요약 끝, 이어서 준비 완료` |
| UserPromptSubmit | thinking | `요청 받음, 생각 중` |
| PreToolUse | working | 도구별 문구 (3-4) / 리액션이면 리액션 문구 |
| PostToolUse 성공 | working | 도구별 완료 문구 (3-4) / 리액션이면 리액션 문구 |
| PostToolUse 실패 | error | `실패: <도구> → 다른 방법 찾는 중` |
| PostToolUseFailure (실패한 도구는 이 이벤트로 옴) | error | `실패: <도구> → 다른 방법 찾는 중` / 테스트 명령이면 despair 리액션 |
| PermissionRequest | waiting | `허락 필요: <도구> 실행해도 될까요?` |
| PermissionRequest (AskUserQuestion, ExitPlanMode) | waiting | `확인 필요: 터미널을 봐 주세요` |
| Notification (permission to use X) | waiting | `허락 필요: X 실행해도 될까요?` |
| Notification (기타 permission) | waiting | `허락 필요: 터미널에서 승인해 주세요` |
| Notification (waiting for your input / idle) | **done** | `다 끝났어요, 다음 지시 기다리는 중` |
| Notification (그 외) | waiting | `확인 필요: <메시지 18자>` |
| Notification (메시지 없음) | waiting | `확인 필요: 터미널을 봐 주세요` |
| Stop | done | `전체 작업 끝! 결과 확인해 보세요` |
| SubagentStop | working | `보조 작업 1개 끝 → 본 작업 계속` (전체 작업이 끝난 뒤나 답을 기다리는 중에 오면 무시) |
| PreCompact | thinking | `대화가 길어서 요약 정리 중` |
| SessionEnd | sleep | `세션 종료, 수고하셨어요` |
| 그 외 | (기록 안 함) | |

- 도구 실패 판단: `tool_response`가 객체이고 `is_error === true` 또는 `success === false` 또는 `error`가 비어있지 않음.
- 문구는 28자에서 자르고 `…`, 끝의 `:`는 지운다.

### 3-4. 도구별 문구 (`base(path)` = 파일 이름만)
| 도구 | 진행 중 | 완료 후 |
|---|---|---|
| Read | `파일 읽는 중: <파일>` | `읽기 완료: <파일> → 다음 단계` |
| Edit, MultiEdit | `코드 수정 중: <파일>` | `수정 완료: <파일> → 다음 단계` |
| Write | `파일 작성 중: <파일>` | `작성 완료: <파일> → 다음 단계` |
| NotebookEdit | `노트북 수정 중: <파일>` | 기본 |
| Bash, PowerShell | `명령 실행 중: <description 또는 command>` | `명령 실행 완료 → 결과 확인 중` |
| Grep | `코드 검색 중: <pattern>` | `검색 완료 → 결과 확인 중` |
| Glob | `파일 찾는 중: <pattern>` | `찾기 완료 → 결과 확인 중` |
| LS | `폴더 확인 중: <폴더>` | 기본 |
| WebSearch | `웹 검색 중: <query>` | `웹 검색 완료 → 내용 정리 중` |
| WebFetch | `웹페이지 읽는 중: <도메인>` | `웹페이지 읽기 완료 → 내용 정리 중` |
| Task, Agent | `보조 에이전트에게 맡김: <description>` | 기본 |
| TodoWrite | `할 일 목록 정리 중` | 기본 |
| TaskCreate | `할 일 추가: <subject>` | 기본 |
| TaskUpdate | completed면 `할 일 하나 완료 체크`, 아니면 `할 일 상태 바꾸는 중` | 기본 |
| Skill | `스킬 불러오는 중: <skill>` | 기본 |
| mcp__서버__도구 | `외부 도구 사용 중: <서버 12자>` | 기본 |
| 그 외 | `<도구> 사용 중` | — |
| (기본 완료) | — | `<도구 12자> 완료 → 다음 단계` |

### 3-5. 리액션 (Bash / PowerShell 명령 기준)
| 시점 | 조건 | reaction | 상태 | 문구 |
|---|---|---|---|---|
| PreToolUse | `rm -rf`(-fr, -Rf 등 r과 f 조합) 또는 `Remove-Item … -Recurse` | scream | working | `으악!! rm -rf 라니요!!` |
| PreToolUse | `git push` + `--force` / `-f` / `--force-with-lease` | faint | working | `강제 푸시…?! (기절)` |
| PostToolUse | 테스트 명령 + 실패 | despair | **error** | `테스트 실패… 좌절 중` |
| PostToolUse | 테스트 명령 + 성공 | cheer | working | `테스트 통과! 만세!` |
| PostToolUse | `git commit` 성공, 출력에 `nothing to commit` 없음 | confetti | working | `커밋 완료! 축하해요 🎉` |
| PostToolUse | `git push` 성공 | rocket | working | `푸시 완료! 슝~` |

- 테스트 명령 정규식 (파일 이름에 test가 있으면 실행 명령일 때만):
  `/\b(npm|pnpm|yarn|bun)\s+(run\s+)?test\b|\b(jest|vitest|pytest|mocha|playwright test|go test|cargo test|phpunit|rspec)\b|--run-tests|\b(node|deno|bun|tsx|ts-node|python3?|py|godot)\b.*\btest\b.*\.(gd|py|js|ts)\b/i`
- 실패 판단: 도구 실패 또는 출력(stdout/stderr/output/error 합친 것)에
  `/\b[1-9]\d*\s+(failed|failing|errors?)\b|\bFAIL(ED)?\b|Tests?:\s+\d+ failed|npm ERR!|error Command failed/i`

### 3-6. 펫에서 허용/거절 (PermissionRequest)
- hook이 `requests/<id>.json`(세션, 프로젝트, 도구, 입력 전체, hook pid)을 쓰고 답을 최대 5분 기다린다. 답이 오면 결정 JSON을 출력한다.
- 기다리는 동안에도 터미널에서 답할 수 있고, 먼저 답한 쪽이 적용된다.
- 펫이 꺼져 있거나(`app.pid`) `AskUserQuestion`의 모양이 다르면 기다리지 않는다 → 터미널에서 답한다.
- 거절에 적은 이유는 `message`로 Claude에게 전달한다.
- 계속 허용: Claude Code가 준 `permission_suggestions` 중 허용 규칙과 `acceptEdits`만, 저장 위치를 `session`으로 바꿔 `updatedPermissions`로 돌려준다.
- `AskUserQuestion`은 `updatedInput.answers`(질문 → 답)로, `ExitPlanMode`는 받은 입력 그대로 `updatedInput`으로 허용한다.
- 터미널에서 먼저 답해도 Claude Code는 hook을 끝내지 않는다. 그래서 같은 세션의 다음 이벤트가 요청 파일을 지운다:
  `PostToolUse` / `PostToolUseFailure`는 도구와 입력이 같은 요청만, `UserPromptSubmit` / `Stop` / `SessionEnd`는 그 세션 전부.
- 터미널에서 거절하면 이벤트가 안 온다. 기다리는 hook이 대화 파일에서 거절 기록을 찾아 카드를 지우고 idle `거절 확인, 다음 지시 기다리는 중`을 보낸다.
- 터미널에서 허용하면 도구가 끝날 때까지 신호가 없다 → 카드는 `PostToolUse` 때(또는 5분 뒤) 사라진다.
- 요청마다 파일이 따로라서 여러 세션이 동시에 물어봐도 섞이지 않는다.

---

## 4. 펫 창

### 4-1. 창
- 기본 크기 220×250에 `petScale`을 곱한 크기. 내용은 `webContents.setZoomFactor(petScale)`.
- frameless, transparent, 리사이즈 불가, 그림자 없음, 작업 표시줄 숨김, always-on-top(`screen-saver` 레벨, 설정으로 끄기 가능).
- macOS: Dock 아이콘 숨김, 모든 Space + 전체화면 위에도 표시.
- 단일 인스턴스. 두 번째 실행 시 숨은 펫을 보이게.
- 기본 위치: 주 모니터 작업 영역 오른쪽 아래 (오른쪽 24px, 아래 8px 여백).
- 저장 위치가 어느 모니터에도 없으면 기본 위치.

### 4-2. 조작
| 동작 | 결과 |
|---|---|
| 드래그 (3px 넘게 움직이면 시작) | main이 10ms마다 커서를 따라 창 이동. 놓으면 위치 저장. 30초 안전 타임아웃 |
| 클릭 | 쓰다듬기 (눌리는 애니메이션 + 말풍선) |
| 더블클릭 | 채팅창 열기 |
| 우클릭 | 메뉴 |
| `Ctrl`+휠 (macOS `Cmd`+휠, 트랙패드 핀치) | 크기 ±0.05 (60ms 간격 제한), 발 위치(아래 가운데) 고정. 그냥 휠은 무시 (v2: 스크롤하다 실수로 바뀌던 것 막음) |
| 마우스 올리기 | 왼쪽 위 `–` 숨기기 버튼 표시 |
| `Ctrl+Alt+M` / `Cmd+Option+M` | 숨기기/보이기 (전역 단축키) |
| 트레이 아이콘 클릭 | 숨기기/보이기. 우클릭은 메뉴 |

### 4-3. 메뉴 (우클릭 / 트레이)
```
마지막 신호: n초 전 (이벤트)      ← 비활성
─
질문하기 (캐릭터 더블클릭)
새 작업 / 작업 목록 / 변경·커밋    (채팅창을 그 화면으로 바로 열기)
Claude 새 채팅 열기
─
캐릭터 ▸  두부 / 감자 / 라떼 / 코딱이 / 뿌직이 / 킁킁이 (라디오)
          ─
          크기: 작게(0.55) / 보통(0.75) / 크게(1.0) (라디오)
          ─
          시즌 코스튬 (산타 모자 등)
          웃긴 소품 (야근 머리띠, 선글라스…)
          ─
          이름 바꾸기…                    (채팅창 위쪽에 이름 칸, 5-2)
설정 ▸    Claude Code 연결 (hooks 설치)   (체크박스, SPEC 9)
          컴퓨터 켜면 자동 실행           (체크박스, 개발 모드에서는 비활성)
          ─
          끝나거나 허락 필요하면 알림 (소리)
          숨겨도 확인 필요하면 나타나기
          ─
          커밋·테스트 리액션
          심심할 때 혼잣말
          ─
          항상 위에 표시
          개발자 도구 열기
─
숨기기 / 보이기   (단축키 표시)
전체 초기화 (크기·위치)
종료
```

### 4-4. 상태 표시
| 상태 | 말풍선 | 배지 | 얼굴/동작 |
|---|---|---|---|
| idle | 연파랑 `#eef5ff` / `#2b5797` | – | 뜬 눈, 미소, 숨쉬기, 눈 깜빡임 |
| thinking | 흰색 + `...` 애니메이션 | – | 위를 보는 눈, 오 입, 갸웃 |
| working | 흰색 + `...` | – | 벌린 입, 통통 뛰기, 팔 흔들기, 땀 |
| done | 초록 `#eefbea` / `#2e7d32`, 앞에 `✓ ` | – | 웃는 눈, 큰 점프 3번, 반짝이 |
| waiting | 노랑 `#fff6e0` / `#a65f00`, 앞에 `? ` | 노란 `?` (`#f5a524`) 깜빡 | 오 입, 들썩, 손 흔들기 |
| error | 빨강 `#fff0f0` / `#c62828`, 앞에 `⚠ ` | 빨간 `!` (`#ff4d4f`) | X눈, 물결 입, 덜덜, 채도 낮춤 |
| sleep | 회색 `#f1f2f4` / `#6b7280` | – | 감은 눈, 일자 입, zzz |

- 말풍선: 최대 210px, **2줄까지** 보이고 넘치면 자름 (`-webkit-line-clamp: 2`).

### 4-5. 상태 타이머
| 조건 | 결과 |
|---|---|
| done 8초 후 | idle (말풍선 숨김) |
| error 4초 후 | working `이어서 진행 중` (채팅창 질문의 실패·취소면 idle) |
| idle 5분 | sleep `쿨쿨...` (말풍선 4초 후 숨김) |
| working/thinking/waiting인데 10분 동안 신호 없음 | idle |
| 받은 상태가 10분보다 오래된 working/thinking/waiting | idle로 처리 |

### 4-6. 여러 터미널 / 경과 시간
- 세션별로 `{ project, last, start }`를 기억.
- `start`: UserPromptSubmit 받을 때, 또는 start가 없는데 thinking/working일 때.
- 말풍선 문구 = `[프로젝트] ` (최근 10분 안에 신호 보낸 세션이 2개 이상일 때만) + 문구 + 경과(1분 이상이면 ` · n분째`, thinking/working/waiting/error일 때).
- Stop: 걸린 시간이 1분 이상이면 문구 뒤에 ` (n분 걸림)`, start 초기화.
- working/thinking 중엔 15초마다 문구 다시 계산.
- 채팅창이 보낸 상태(`local: true`)는 세션 기록에 넣지 않음.

### 4-7. 캐릭터 (6종, 모두 오리지널 SVG)
공통: viewBox `0 0 160 175`. 웃는 눈/감은 눈/X눈, 오/일자/물결 입, 땀, 반짝이, zzz, 그림자는 모든 스킨이 공유한다.
스킨은 몸통·팔·발·머리 장식과 **성격이 보이는 표정**(뜬 눈, 눈썹, 미소, 벌린 입, 볼터치)을 따로 그린다.
눈 위치 (60,98) / (100,98), 입 y≈110~126 을 기준으로 몸통을 그린다.

| id | 이름 | 성격 | 모습 | 특수 애니메이션 |
|---|---|---|---|---|
| tofu | 두부 | 순둥이 | 둥근 네모 두부, 위에 간장 + 파 2조각, 걱정 눈썹, 작은 입 | – |
| potato | 감자 | 느긋한 귀차니스트 | 둥근 갈색 감자, 점, 떡잎 두 장, 반쯤 감긴 눈 | – |
| mug | 라떼 | 카페인 풀충전 | 흰 머그컵, 손잡이, 하트 라떼아트, 김 2줄, 별 박힌 눈, 활짝 웃음 | 김이 올라감 (작업 중 빠르게, 잠들면 꺼짐) |
| booger | 코딱이 | 장난꾸러기 | 연두색 끈적한 방울, 말린 코털, 늘어진 콧물, 한쪽만 올린 눈썹, 송곳니 | 젤리처럼 출렁, 콧물 늘었다 줄었다 |
| poop | 뿌직이 | 근거 없는 자신감 | 3단 똥, 금색 왕관(시즌 모자를 쓰면 숨김), 흰 왕방울 눈, 당당한 눈썹 | 파리 한 마리가 주위를 돎 (작업 중 빠르게) |
| sock | 킁킁이 | 부끄럼쟁이 | 줄무늬(빨강/파랑) 양말, 앞코 구멍으로 발가락, 기운 자국, 냄새 김(초록), 피하는 눈, 진한 볼 | 냄새 김 올라감 |

v1 그림에서 바꿨다 (사람 요청, 2026-12-24): 더 귀엽게, 성격대로.

### 4-8. 웃긴 소품 (설정 `fun`)
| 상태 | 소품 |
|---|---|
| thinking | 머리 오른쪽 위 톱니바퀴 회전 |
| working | 빨간 머리띠 `야근 모드` + 뒤 끈 펄럭 |
| done | 선글라스 위에서 떨어져 착용 (웃는 눈은 숨김) |
| error | 하얀 영혼이 몸에서 빠져나가 위로 사라짐 (반복) |
| sleep | 콧물 풍선 부풀었다 줄었다 |

### 4-9. 리액션 애니메이션 (설정 `reactions`)
리액션 중에는 소품과 기본 얼굴을 숨기고 리액션 얼굴만 표시한다.
| reaction | 시간 | 모습 |
|---|---|---|
| confetti | 2.6초 | 웃는 눈 + 벌린 입, 큰 점프, 팔 만세, 꽃가루 34개 터짐 |
| cheer | 2.6초 | 위와 같고 꽃가루 18개 |
| rocket | 1.8초 | 웃는 얼굴로 통통, 옆에서 로켓이 위로 날아감 |
| despair | 3.2초 | 머리 위 비구름(빗방울), 감은 눈 + 물결 입, 납작해짐, 채도 낮춤 |
| scream | 1.8초 | 눈 커짐 + 입 크게, 빠르게 떨림, 양옆 빨간 놀람 선 |
| faint | 2.7초 | 흔들리다 왼쪽 아래 모서리 기준으로 뒤로 넘어갔다 일어남 (창 밖으로 안 나가게) |

### 4-10. 시즌 코스튬 (설정 `season`, 1시간마다 확인)
| 기간 | 코스튬 |
|---|---|
| 12월 전체 | 산타 모자 (빨강 + 흰 털 테두리 + 방울 + 호랑가시 잎) |
| 1월 1~15일 | 파티 고깔 (줄무늬 + 별) |
| 10월 20~31일 | 마녀 모자 (보라 + 주황 띠 + 별) |
- 코스튬 중엔 두부·감자·코딱이의 머리 장식과 뿌직이의 왕관을 숨긴다.
- 모자와 `야근 모드` 머리띠는 (0,0)이 머리에 닿는 점. 캐릭터마다 위치·기울기·크기를 `pet.css`의 `--hat` / `--band`로 정한다. 라떼는 커피와 김이 보이게 컵 가장자리에 걸친다.

### 4-11. 혼잣말 (설정 `chatter`)
- idle 또는 sleep이고 말풍선이 비어 있을 때, 1~3분마다 한 줄을 5초 보여준다.
- sleep이면 잠꼬대 목록, 아니면 `개발 드립 + 캐릭터 대사 + 시간대 멘트(2배 가중치)`에서 랜덤.
- 클릭(쓰다듬기) 시: 반은 클릭 대사, 반은 혼잣말 대사. 자고 있으면 깨우기 대사.

**개발 드립**: 커밋 메시지에 "fix"만 쓰지 마세요… / console.log 다 지우셨죠? / 버그 아니고 기능이에요. 그렇다고 해요 /
Ctrl+S 누르셨어요? / 오늘의 운세: 머지 충돌 주의 / it works on my machine ✨ / git push --force 는 사랑이 아니에요 /
세미콜론 하나에 3시간 쓴 적 있죠? / 1 + '1' = '11' … 자바스크립트 너란 녀석 / node_modules 무게 = 블랙홀 /
리팩토링은… 다음 생에 / TODO 주석이 벌써 몇 개예요 / 변수 이름 짓기가 제일 어려워요 / Stack Overflow 여셨죠? 다 보여요 /
타입 에러는 친구예요. 친구예요… / 지금 아무것도 안 하는 중이에요. 같이 쉴래요? / 저 방금 빈둥거리기 레벨업 했어요 /
CSS 가운데 정렬 성공하면 소원 비세요 / 테스트 코드는 짜셨어요? …저도 안 짰어요 / 어제의 내가 짠 코드가 제일 무서워요 /
배포 버튼은 무겁게 눌러요 / 오늘도 무사히 퇴근 기원

**시간대**: 8~10시 커피 수혈 시간, 아침부터 코딩? 멋있어요 / 11시 점심 메뉴 고민 중… 뭐 드실 거예요? /
12시 점심시간! 코드는 도망 안 가요, 밥은 드시고 해요 / 14~16시 3시의 졸음… 버텨요!, 당 떨어져요… 간식 어때요? /
17~19시 퇴근각 재는 중이세요?, 저녁 뭐 드세요? / 21~2시 밤 코딩 감성 인정, 이 시간에 짠 코드는 내일 다시 봐요 /
2~6시 지금 몇 시인지 아세요…?, 새벽 코딩은 버그를 부른대요, 이제 자요… 진짜로… /
월요일 오전 월요일… 화이팅… / 금요일 불금이에요! 배포는 하지 마요, 금요일 배포 = 주말 출근 /
주말 주말에도 코딩? 진짜 멋있어요, 주말인데… 쉬셔도 돼요

**캐릭터 대사**
- 두부: 저는 두부. 멘탈도 두부예요 / 세게 누르면 부서져요… / 간장 한 방울이 제 자존심 / 말랑말랑한 코드가 좋아요
- 감자: 감자는 오늘도 굴러가요 / 저 원래 고구마 아니에요 / 튀겨지기 싫어요… / 감자칩 될 바엔 개발자 할래요
- 라떼: 카페인 충전 100% / 저 식기 전에 일 끝내세요 / 리필은 셀프 / 오늘 몇 잔째예요?
- 코딱이: 방금 콧구멍에서 탈출했어요 / 손가락 조심하세요. 저 끈적해요 / 저 끈적해서 버그도 붙잡아요 / 휴지 말고 저를 봐 주세요 / 책상 밑에 붙이지 마세요… / 코 파다가 코딩하면 안 돼요 / 저는 자연산이에요 / 에취! …아 죄송해요
- 뿌직이: 뿌직! / 코드가 똥이라고요? 저한텐 칭찬이에요 / 물 내리지 마세요… / 냄새는 기분 탓이에요 / 레거시 코드… 저랑 친척이래요 / 파리야 그만 따라와 / 똥손이라고요? 저 손 없는데요 / 오늘 쾌변하셨나요?
- 킁킁이: 세탁기 가기 싫어요 / 짝 잃은 양말… 그게 저예요 / 킁킁… 제 냄새 아니에요 / 빨래통 탈출 3일차 / 발가락 삐져나온 거 모른 척해 주세요 / 냄새도 실력이에요 / 건조기는 무서워요 / 어제 신었던 거 아니에요… 그제예요

**잠꼬대**: 음냐… 버그 잡았어요… / zzZ… 배포… 성공… / 드르렁… 세미콜론… / …5분만…
**클릭**: 헤헤, 간지러워요! / 코딩 화이팅! / 커밋은 하셨어요? / 물 한 잔 마셔요 / 오늘도 수고하셨어요 / 스트레칭 한 번! /
찌르지 마세요… 버그 나와요 / 저 지금 쉬는 중인데요? / 한 번만 더 누르면 커밋할 거예요 / 꺄르르 / 오늘 코드 예쁘네요 / 어깨 펴세요!
**깨우기**: 앗, 깼어요! / 5분만 더… / 꿈에서 버그 잡고 있었는데요! / 저 안 잤어요. 눈만 감았어요
**캐릭터 변경 시**: `안녕하세요! 저는 <이름>야`

### 4-12. 허락 카드
- 요청이 있으면 말풍선 대신 카드: `[프로젝트] 허락 필요: <도구>` + 입력 전체(넘치면 스크롤) + 남은 시간(`분:초`) + 거절 이유 칸(선택, Enter = 거절) + `거절` / `허용`.
- `×`: 답하지 않고 카드만 닫는다 (터미널에서 이미 허용했을 때). hook은 조용히 끝나고 터미널 질문은 그대로. 펫은 말풍선 없이 idle.
- 계속 허용할 규칙이 있으면 아래에 `이번 세션 계속 허용: <규칙>` 버튼. 무엇이 허용되는지 그대로 보여준다.
- `AskUserQuestion`: `Claude의 질문`. 질문마다 보기(하나/여러 개) + 직접 적기. 모두 답해야 `보내기`가 켜진다. 거절은 `답 안 하기`.
- `ExitPlanMode`: `계획 확인`. 계획 전체 + 고칠 점 칸 + `더 고치기` / `이대로 시작`.
- 여러 건이면 오래된 것부터 하나씩, 제목 뒤에 ` (외 n건)`. 카드가 바뀌면 0.6초 동안 버튼을 잠근다 (더블클릭으로 다음 요청을 허용하는 것 방지).
- 카드가 있는 동안만 창이 위·옆으로 커지고(화면 안으로 보정), 배율은 최소 0.75.
- 누르면 working `이어서 진행 중`. 다른 세션의 신호가 와도 카드는 남는다.
- 숨겨져 있으면 펫 다시 보이기 (설정 `popOnAlert`).

### 4-13. 커밋 카드
- 작업(한 차례)이 끝났고 **그 차례에 파일이 바뀌었거나 커밋이 생겼으면** 말풍선 대신 초록 카드: `[프로젝트] 작업 끝! 파일 n개 바뀜` + 파일 목록 + `변경 보기` / `커밋`. 바뀐 게 없으면 뜨지 않는다. 목록에는 그 전부터 커밋 안 된 파일도 함께 나온다.
- `커밋` → Claude가 메시지 초안을 쓰고 → 확인·수정 → `n개 커밋`. 적힌 파일만 커밋한다. 비밀번호가 있을 수 있는 파일은 빼고 몇 개인지 알려준다. 목록 한도(200개)를 넘으면 `변경 보기`만.
- 올릴 커밋이 있으면 이어서 `커밋 n개를 올릴까요?` + 저장소·브랜치 + `나중에` / `올리기` (5-10과 같은 확인 창).
- `변경 보기`는 채팅창을 그 대화의 `변경·커밋`으로 연다. `×`, `나중에`, 5분 동안 안 누름, 같은 대화의 다음 차례 시작이면 닫힌다. 답하지 않은 카드의 변경은 다음 차례 끝에 다시 보여준다.
- 허락 카드가 먼저다. 여러 대화면 먼저 끝난 것부터 하나씩.

---

## 5. 채팅창

### 5-1. 창
- 펫과 **별도 창**. frame 없음, 리사이즈 가능(최소 300×360), 배경 불투명, 작업 표시줄 숨김, 항상 위(`floating`, 펫보다 낮게).
- 위쪽 바를 잡고 이동 (`-webkit-app-region: drag`, 버튼/셀렉트는 no-drag). 가장자리로 크기 조절.
- 위치·크기 저장 (300ms 디바운스). 저장 위치가 화면 밖이면 기본 위치.
- 기본 위치: 펫 왼쪽, 아래쪽 맞춤. 왼쪽에 공간이 없으면 펫 위. 화면 안으로 보정.
- 닫기(×, Esc, 창 닫기) = 숨기기. 앱 종료 때만 실제로 닫음.
- 열 때마다 포커스 + 입력창 포커스.
- 색 테마는 캐릭터를 따라감 (5-6).

### 5-2. 위쪽 바
대화 선택 셀렉트 · `브라우저로 ↗` · `초기화` · `×`
- 셀렉트: 필요한 만큼만 (110~190px), 버튼은 오른쪽 정렬.
- 메뉴 `이름 바꾸기…`로 열면 위쪽 바 아래에 이름 칸. Enter 저장, Esc 닫기, 비우면 캐릭터 이름.
  이름은 캐릭터를 바꿔도 유지되고, 인사말과 `생각 중` 문구에 받침에 맞는 조사로 들어간다.
- 탭은 없다. 채팅 창 = Code 탭(5-4) 하나. (예전 Claude 탭은 실제로는 Claude Code `-p`라서
  웹/앱 대화 기록·메모리가 없어 삭제함. 일반 질문은 5-3으로 Claude 웹/앱에 넘긴다.)
- 아래 입력창 안내: `터미널 대화 보고 물어보기 (Shift+Enter 줄바꿈)`

### 5-3. `브라우저로 ↗` (일반 질문은 Claude 웹/앱으로)
- 누르면 위쪽 바 아래에 첫 질문 입력칸이 열리고/닫힘. 안내: `Claude 웹에서 물어볼 첫 질문 (Enter 열기, Esc 닫기)`
- `열기`(Enter): 질문을 클립보드에도 복사하고 `claude://claude.ai/new?q=<질문>` 열기.
  데스크톱 앱이 없으면(`app.getApplicationNameForProtocol('claude://')`가 빈 값) `https://claude.ai/new?q=` 로.
  빈 질문이면 `?q=` 없이 새 채팅만.
- claude.ai는 `?q=`로 채운 프롬프트에 주의 경고를 띄운다 (끌 수 없음, 알고 씀).
- 결과 안내: `<Claude 앱|웹 브라우저>에서 질문을 채워서 열었어요. 안 채워져 있으면 Ctrl+V를 눌러 주세요.`
  (빈 질문이면 `<Claude 앱|웹 브라우저>에서 새 채팅을 열었어요.`) 입력칸은 비우고 닫음.

### 5-4. Code 탭 (터미널 대화 보기 + 그 맥락으로 질문)
**대화 목록**
- `~/.claude/projects/*/*.jsonl` 중 수정 시간 최신 12개 + sessions.json 병합 (ts는 둘 중 큰 값과 파일 mtime 중 최대).
- 각 파일 앞 64KB에서 `cwd` 필드를 찾아 프로젝트 이름으로 사용. 없으면 폴더 이름.
- `pet-sessions.json`에 있는 ID는 제외. 파일 없는 건 제외. 최신순.
- 위쪽에 보고 있는 대화 이름 (`자동 · <프로젝트>`). 바꾸는 곳은 `작업 목록` 하나 (5-11).
- 자동 모드: 2초마다 확인해서 더 새 세션이 있고 지금 대화가 30초 넘게 조용하면 옮겨 감 (채팅창이 보일 때만).
- 같은 대화를 다시 불러오면 펫과 주고받은 말은 맨 아래에 남긴다.

**대화 읽기**
- 처음: 파일 끝 800KB만 읽고(첫 줄은 잘렸을 수 있어 버림) 최근 300개 항목. 잘렸으면 `(앞부분은 생략하고 최근 대화만 보여 드려요)`.
- 이후: 500ms마다 파일 크기 확인 → 늘어난 부분만 읽기. 마지막 줄이 덜 써졌으면 다음 번까지 보관. 파일이 줄면 처음부터.
- 화면 항목은 최대 400개 유지. 맨 아래 근처(60px)에 있을 때만 자동 스크롤.

**JSONL 항목 → 화면**
| 항목 | 표시 |
|---|---|
| `isMeta`, `isSidechain`, user/assistant가 아닌 type | 무시 |
| user 텍스트 | 파란 말풍선 (내 질문). `<system-reminder>…</system-reminder>` 제거 |
| user `<command-name>/x</command-name><command-args>y` | `/x y` |
| user `<local-command-stdout>` 등 | 무시 |
| user `<bash-input>cmd</bash-input>` | `! cmd` |
| user tool_result 중 is_error | 빨간 작은 줄 `⚠ <90자>` |
| assistant text | 흰 말풍선 (마크다운) |
| assistant tool_use | 회색 작은 줄 `· <도구>: <파일이름 또는 command/pattern/url/query/description/prompt>` (90자) |
| assistant thinking | 무시 |

**질문**
- 입력창 안내: `터미널 대화 보고 물어보기 (Shift+Enter 줄바꿈)`
- 터미널 대화가 선택돼 있으면: 처음엔 `--resume <터미널 세션> --fork-session`, 이후엔 `--resume <갈라진 세션>`.
  작업 폴더는 그 세션의 cwd (대화가 폴더별로 저장되기 때문).
- 선택된 대화가 없으면 홈 폴더에서 새 대화.
- 내 질문은 주황 말풍선 `펫에게 · <질문>` 으로 같은 목록에 표시 (터미널에는 안 들어감).
- 갈라진 대화는 그 시점의 사진이라, 다음 질문 때 아래면 자동으로 다시 갈라진다 (`새 대화` 버튼 없음):
  선택한 터미널 대화가 바뀌었거나, 그 대화 파일의 수정 시각이 갈라질 때와 달라졌을 때(터미널에서 대화가 더 진행됨).
  이때 펫과 주고받던 이전 질문 맥락은 끊긴다.
- 터미널 대화가 없을 때 안내: `터미널 대화가 아직 없어요. 터미널에서 claude 로 질문 하나 보내면 여기에 같이 떠요. 지금 질문하시면 제가 따로 대답해 드릴게요.`

### 5-5. 질문 공통
- 질문은 **stdin**으로 전달. Windows는 `shell: true`로 `claude`(.cmd 대응), 명령줄엔 고정 인자만.
- env에 `BIG_STAR_PET_ASK=1`.
- 앱을 바로가기로 켜면 PATH가 부족할 수 있음 → 시작할 때 PATH 보강:
  macOS는 로그인 셸에서 `$PATH` 읽기 + `~/.local/bin`, `~/.claude/local`, `/opt/homebrew/bin`, `/usr/local/bin`, `~/.npm-global/bin`.
  Windows는 `~/.local/bin`, `%APPDATA%/npm`.
- 결과: stdout의 마지막 `{`로 시작하는 줄을 JSON으로 파싱 → `result`, `session_id`, `total_cost_usd`, `is_error`.
  파싱 실패 시 종료 코드 0이고 출력이 있으면 그대로 답변, 아니면 에러.
- 새 대화·fork의 ID는 `--session-id`로 미리 정하고 실행 전에 `pet-sessions.json`에 기록 (취소해도 목록에서 숨김).
- 동시에 질문 하나만. 5분 타임아웃 (`5분이 넘어서 멈췄어요`). 대기 중엔 `보내기` → `취소` (Windows는 `taskkill /T /F`).
- `claude`를 못 찾으면: `"claude" 명령을 찾지 못했어요. 터미널에서 claude 가 실행되는지 확인해 주세요.`
- 대기 중 안내: `<캐릭터 이름>가 생각 중...` (터미널 대화를 보고 있으면 `터미널 대화 내용 보고 생각 중...`)
- 펫 반응: 보내면 thinking, 답 오면 done, 실패하면 error (`pet-state` IPC, 펫 세션 기록 안 함).
- 답변 아래 비용 `$0.000` 작게 표시.
- 입력: Enter 보내기, Shift+Enter 줄바꿈, 한글 조합 중 Enter 무시(`isComposing`).

### 5-6. 마크다운 (가볍게)
- ```` ``` ```` 코드 블록 → 어두운 블록 + 오른쪽 위 `복사` 버튼 (누르면 `복사됨!` 1.5초). 버튼이 코드 가리지 않게 위 여백.
- `` `코드` ``, `**굵게**` 만 지원. 나머지는 이스케이프한 텍스트 그대로 (줄바꿈 유지).

### 5-8. 다음 지시 예약
- `예약` 버튼: 입력한 글을 보고 있는 터미널 대화의 다음 지시로 남긴다. 그 세션이 작업 중일 때만 켜진다.
- 세션의 `Stop` hook이 지시를 꺼내 `additionalContext`로 돌려준다 → Claude가 멈추지 않고 이어서 한다. 펫은 thinking `예약한 지시 시작, 생각 중`, 끝 알림 없음.
- 기다리는 지시는 입력창 위에 표시, `취소` 가능. 더 예약하면 뒤에 붙는다.
- 이미 멈춰 입력을 기다리는 터미널에는 넣을 수 없다. Esc로 중단하면 `Stop`이 없어서 다음 작업이 끝날 때 전달된다.

### 5-9. 펫에서 새 작업
- `새 작업`: 폴더(최근 대화들의 폴더 + `폴더 고르기…`)와 시킬 일을 적고 시작. 터미널 없이 그 폴더에서 `claude -p`(stream-json, 질문은 stdin)를 실행한다.
- 보통 세션과 같다: hook이 돌아서 펫이 반응하고, 허락·질문·계획은 카드로 답한다. 대화는 목록에 `(펫 작업)`으로 나온다. 연결(hooks)이 안 돼 있으면 시작하지 않는다.
- 펫 작업을 보고 있을 때 아래 칸은 복사본에 묻는 게 아니라 **그 작업을 이어서** 시킨다. 작업 중엔 Enter = 예약(5-8), 버튼 = `멈추기`.
- 답할 터미널이 없으므로 카드는 **시간 제한 없이** 답할 때까지 남는다 (남은 시간과 `×` 없음). 대신 거절하지 않는다. 그만두려면 `멈추기`.
  이 카드는 hook이 아니라 main이 만든다 (`BIG_STAR_PET_WORK`가 있으면 hook은 기다리지 않음).
- 여러 작업을 동시에 할 수 있다. 펫은 하나이고, 카드는 오래된 것부터 하나씩 `[폴더]`를 붙여 보여준다.
- 앱을 종료하면 작업도 멈춘다 (고친 파일과 대화는 남음). 작업의 SessionEnd는 무시한다 (차례마다 와서 펫이 잠들기 때문).

### 5-10. 변경·커밋
- `변경·커밋 n`: 보고 있는 대화의 폴더에서 마지막 커밋 뒤에 바뀐 파일(새 파일 / 수정 / 삭제, +줄 -줄). 누르면 대화 대신 목록이 보이고, 파일을 펼치면 바뀐 줄을 색으로 보여준다.
- 내가 직접 고친 것도 섞여 나온다 (누가 고쳤는지는 구분하지 않음). git 폴더가 아니면 안내만.
- **커밋**: 체크한 파일만 (비밀번호·키가 흔히 든 `.env`, `*.pem` 등은 처음엔 체크 해제). 메시지가 비어 있으면 버튼이 `메시지 쓰기`: Claude(haiku, 도구 없음, 대화 저장 안 함)가 고른 파일의 diff로 초안을 쓰고, 사람이 확인·수정한 뒤 `n개 커밋`.
- **올리기(push)**: 안 올린 커밋이 있을 때만 버튼이 보인다. 저장소·브랜치·커밋 수를 보여주고 물어본 뒤 같은 이름의 브랜치로 올린다. 강제 푸시는 하지 않는다.
- 로그인은 이 PC의 git 로그인을 그대로 쓴다. 없으면 git이 띄우는 로그인 창에서 한 번 로그인한다. 펫은 비밀번호나 토큰을 받거나 저장하지 않는다. 실패하면 이유와 할 일을 한국어로 안내.
- 성공하면 펫이 confetti / rocket 리액션.
- 목록과 diff는 git을 읽기만 한다. 파일 200개, 파일당 20만 자까지. 대화를 열 때, 작업이 끝날 때, 버튼을 누를 때 다시 읽는다.

### 5-11. 작업 목록
- `작업 목록 n` (n = 작업 중 + 답 기다림). 최근 대화마다 폴더, 상태, 마지막 신호 문구. 누르면 그 대화를 연다. 맨 위 `자동 (최근 대화)`은 가장 최근 대화를 따라간다. 고른 것은 테두리로 표시.
- 순서와 상태: `답 기다림` → `작업 중` → `10분 넘게 조용함` → `끝남` → `쉬는 중` → `종료됨`. 신호가 올 때마다 바뀐다.
- 펫을 켜기 전의 상태는 모르므로 첫 신호가 올 때까지 `쉬는 중`으로 보인다.

### 5-7. 캐릭터별 채팅창 색
| 캐릭터 | 바 | 바 글씨 | 버튼 글씨 | 강조(보내기) | 내 말풍선 | 배경 |
|---|---|---|---|---|---|---|
| tofu | #ece4cf | #4a3b22 | 바 글씨 | #8a6a3d | #f4eedf | #fffefa |
| potato | #d9ab72 | #3f2a12 | 바 글씨 | #a8743c | #f3dfc3 | #fffaf3 |
| mug | #b98a63 | #fff8f0 | **#4a2c18** | #7a4a2a | #f0e2d3 | #fffbf7 |
| booger | #b6d35c | #2e3a10 | 바 글씨 | #7e9f32 | #e4f0bd | #fbfdf3 |
| poop | #b07a45 | #fff7ee | **#4a2c12** | #8e5c2c | #f0dcc5 | #fffaf4 |
| sock | #e8e2d4 | #3d3a33 | 바 글씨 | #e35d5b | #f4efe4 | #fffdf9 |
- **글씨가 배경에 묻히지 않게**: 선택된 탭(흰 배경)과 셀렉트는 버튼 글씨 색, 펼친 목록은 흰 배경 + `#222`, 선택 항목은 강조색 배경 + 흰 글씨.
- 터미널 쪽 내 질문 말풍선은 `#e7edf3` / `#22313d` 고정.

---

## 6. 알림 (설정 `notify`)
- Windows: `app.setAppUserModelId(...)` 설정 후 Electron `Notification` 사용 (소리 있음).
- 허락 필요(waiting): 항상 알림 `? 확인 필요 · <프로젝트>` / 문구.
  단, `PermissionRequest`는 알리지 않는다 (답이 없으면 몇 초 뒤 Claude Code가 보내는 `Notification`으로 한 번만).
- Stop: 세션 요청 시작부터 30초 이상 걸렸거나, 시스템 유휴 시간 30초 이상일 때만 `✓ 작업 끝 · <프로젝트>` /
  `n분 걸렸어요. 결과 확인해 보세요` (1분 미만이면 `결과 확인해 보세요`).
- 알림 클릭 → 펫 보이기.
- 숨겨져 있어도 waiting/done이면 펫 다시 보이기 (설정 `popOnAlert`).

## 7. 전체 초기화
캐릭터 크기 0.75, 펫 기본 위치, 채팅창 380×560 + 기본 위치. 캐릭터 종류와 설정은 유지.
채팅창 `초기화` 버튼, 메뉴, `pnpm run reset` 모두 같은 동작.

## 8. 명령 스크립트
| 명령 | 동작 |
|---|---|
| `setup` / `remove` | 3-1 |
| `check` | settings.json 존재/형식, `disableAllHooks`, 펫 hook 등록 이벤트와 파일 존재, hook 직접 실행 테스트(Stop을 보내서 펫 점프), `node --version` 확인, 다음 단계 안내 (`/hooks`, 재시작) |
| `demo` | 3.5초마다 상태 10개 순서대로 (thinking → working → working → error → working → waiting → working → done → sleep → idle) |
| `show` / `hide` / `toggle` / `reset` | command.json 기록 (main이 250ms 폴링으로 처리) |

## 9. 설치 파일 / 자동 실행 (v2에서 새로)
- electron-builder: Windows nsis(`big-star-pet Setup.exe`), macOS dmg. 앱 이름 `big-star-pet`.
- hook 파일은 asar 밖(`asarUnpack`)에 두고, 설치된 앱의 메뉴 `설정 ▸ Claude Code 연결`로 hooks 설치/제거 가능하게.
- 자동 실행: `app.setLoginItemSettings({ openAtLogin })` — 설정 메뉴 체크박스 `컴퓨터 켜면 자동 실행`.
- 개발 모드에서는 v1처럼 `pnpm run setup`으로 hook 설치.
