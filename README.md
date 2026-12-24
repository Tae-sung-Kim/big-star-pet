# big-star-pet

Claude Code가 일하는 상태에 맞춰 움직이는 데스크톱 펫이에요.
생각 중이면 갸웃하고, 일하면 통통 뛰고, 허락이 필요하면 손을 흔들고, 끝나면 점프해요.
더블클릭하면 작은 채팅 창에서 바로 질문할 수도 있어요.

Windows와 macOS에서 동작해요.

## 준비물

- [Claude Code](https://claude.com/claude-code) (`claude` 명령이 터미널에서 실행돼야 해요)
- [Node.js](https://nodejs.org) 18 이상 — Claude Code가 펫에게 신호를 보낼 때 `node`로 실행해요

## 설치

자세한 단계는 [INSTALL.md](INSTALL.md)에 있어요. 요약하면:

### 설치 파일로 (권장)

1. `big-star-pet Setup.exe`(Windows) 또는 `big-star-pet.dmg`(macOS)를 실행해요.
   - 서명이 없는 앱이라 Windows는 SmartScreen에서 "추가 정보 > 실행", macOS는 처음 한 번 우클릭 > 열기가 필요해요.
2. 펫을 우클릭 → `설정 > Claude Code 연결 (hooks 설치)` 체크
3. 이미 켜져 있던 Claude Code는 껐다가 다시 켜요.
4. 원하면 `설정 > 컴퓨터 켜면 자동 실행`도 체크해요.

### 소스에서 `pnpm install` (Windows, macOS)

```bash
pnpm install
pnpm run setup   # ~/.claude/settings.json에 hooks 등록 (백업을 먼저 만들어요)
pnpm dev         # 펫 실행
pnpm run check   # 연결이 안 되면 무엇이 문제인지 알려줘요
```

## 사용법

| 동작 | 결과 |
|---|---|
| 드래그 | 이동 (위치 기억) |
| 클릭 | 쓰다듬기 |
| 더블클릭 | 채팅 창 열기 |
| 우클릭 / 트레이 아이콘 우클릭 | 메뉴 |
| `Ctrl`+휠 (macOS `Cmd`+휠) | 크기 조절 |
| `Ctrl+Alt+M` / `Cmd+Option+M`, 트레이 아이콘 클릭 | 숨기기 / 보이기 |

### 채팅 창

- **Claude 탭**: 일반 질문. 여기서 바로 대답해요 (웹 검색 가능). `앱으로 ↗`를 누르면 Claude 앱/웹에서 이어갈 수 있어요.
- **Code 탭**: 터미널에서 돌아가는 Claude Code 대화를 실시간으로 보여주고, 그 대화 맥락으로 질문할 수 있어요.
  질문은 대화를 복사(fork)해서 하기 때문에 터미널의 원래 대화는 바뀌지 않아요.

### 상태

| 상태 | 언제 | 펫 |
|---|---|---|
| idle | 대기 | 숨쉬기, 눈 깜빡임 |
| thinking | 요청을 받았을 때 | 위를 보며 갸웃 |
| working | 도구 사용 중 (파일 읽기, 명령 실행…) | 통통 뛰기, 땀 |
| waiting | 허락이 필요할 때 | 노란 `?`, 손 흔들기 |
| done | 작업이 끝났을 때 | 점프 3번, 반짝이 |
| error | 도구가 실패했을 때 | 빨간 `!`, 덜덜 |
| sleep | 5분 동안 아무 일 없을 때 / 세션 종료 | 쿨쿨, zzz |

### 리액션

| 명령 | 펫 |
|---|---|
| `rm -rf` | 비명 |
| `git push --force` | 기절 |
| 테스트 실패 / 통과 | 좌절 / 만세 |
| `git commit` | 꽃가루 |
| `git push` | 로켓 |

### 이름 바꾸기

펫 우클릭 → `캐릭터` → `이름 바꾸기…`에서 원하는 이름(12자까지)을 지어 주세요. 비워 두면 원래 이름으로 돌아가요.

### 알림

허락이 필요하면 펫 위에 뜨는 카드에서 바로 `허용` / `거절`할 수 있어요. 터미널에서 답해도 돼요.

허락이 필요할 때, 그리고 오래 걸린 작업(30초 이상)이나 자리를 비운 사이에 끝난 작업은 알림과 소리로 알려줘요.
메뉴 `설정`에서 끌 수 있어요.

## 명령 (소스에서 실행할 때)

| 명령 | 하는 일 |
|---|---|
| `pnpm dev` | 개발 실행 |
| `pnpm run setup` / `remove` | hooks 설치 / 제거 |
| `pnpm run check` | 연결 검사 |
| `pnpm run demo` | 상태 10개를 3.5초마다 차례로 보여주기 |
| `pnpm run show` / `hide` / `toggle` / `reset` | 펫 보이기 / 숨기기 / 전환 / 크기·위치 초기화 |
| `pnpm verify` | 타입 검사 + 린트 + 테스트 + 빌드 |
| `pnpm run shortcut` | 바탕화면 바로가기 만들기 (소스로 쓸 때, 터미널 없이 실행) |
| `pnpm dist` | 설치 파일 만들기 (지금 OS용) |
| `pnpm release` | `pnpm dist` 다음에 실행. 배포용 zip 2개 (`dist/big-star-pet-<버전>.zip`, `-source.zip`) |

## 지우는 법

1. **먼저** 펫 메뉴에서 `설정 > Claude Code 연결` 체크를 풀어요 (소스 실행이면 `pnpm run remove`).
   이걸 안 하면 Claude Code가 없어진 파일을 실행하려다 hook 오류를 보여줘요.
2. 앱을 지워요 (Windows: 설정 > 앱, macOS: 응용 프로그램 폴더에서 휴지통으로).
3. 펫 설정까지 지우려면 `~/.big-star-pet` 폴더를 지워요.

hooks를 설치하거나 지울 때마다 `~/.claude/settings.json.bak-<시각>` 백업이 생겨요.
기존 statusLine 등 다른 설정은 건드리지 않아요.
