# big-star-pet 설치 방법

| 방법 | 받을 파일 | 운영체제 |
|---|---|---|
| A. 설치 파일 | `big-star-pet-<버전>.zip` | Windows |
| B. 소스에서 `pnpm install` | `big-star-pet-<버전>-source.zip` | Windows, macOS |

## 공통 준비물

- **Claude Code**: 터미널에서 `claude` 명령이 실행돼야 해요.
- **Node.js 18 이상**: 터미널에서 `node --version`이 나오면 돼요. 없으면 <https://nodejs.org> 에서 LTS 버전을 설치해요.
  (Claude Code가 펫에게 신호를 보낼 때 `node`로 실행해요)

---

## A. 설치 파일 (Windows)

`big-star-pet-<버전>.zip` 압축을 풀면 `big-star-pet Setup.exe`가 있어요.

1. `big-star-pet Setup.exe` 실행
   - "Windows의 PC 보호" 창이 뜨면 **추가 정보 → 실행** (서명 안 된 앱이라 뜨는 경고예요)
2. 설치가 끝나면 화면 오른쪽 아래에 펫이 나타나요.
3. 펫을 **우클릭 → 설정 → Claude Code 연결 (hooks 설치)** 체크
   - 안내 창이 뜨면 연결 완료. `~/.claude/settings.json` 백업이 같이 만들어져요.
4. 이미 켜져 있던 Claude Code(터미널)는 **껐다가 다시 켜요.**
5. (선택) **설정 → 컴퓨터 켜면 자동 실행** 체크

Claude Code에 아무거나 시키면 펫이 생각하고, 일하고, 끝나면 점프해요.

---

## B. 소스에서 `pnpm install` (Windows, macOS)

`big-star-pet-<버전>-source.zip` 압축을 풀고, 그 폴더에서 터미널(Windows는 PowerShell 또는 Git Bash)을 열어요.

```bash
# pnpm이 없으면 한 번만
npm install -g pnpm

pnpm install      # Electron 다운로드 포함, 처음엔 몇 분 걸려요
```

그 다음 둘 중 하나를 골라요.

### B-1. 바로 실행

```bash
pnpm run setup    # Claude Code에 hooks 연결 (settings.json 백업 후 수정)
pnpm dev          # 펫 실행 — 터미널을 닫으면 펫도 꺼져요
```

이미 켜져 있던 Claude Code는 껐다가 다시 켜요.
연결이 잘 됐는지는 `pnpm run check`로 확인할 수 있어요.

매번 터미널을 열기 귀찮으면 바탕화면 바로가기를 만들어요:

```bash
pnpm run shortcut   # Windows: 바탕화면 big-star-pet.lnk / macOS: ~/Applications/big-star-pet.app + 바탕화면
```

더블클릭하면 터미널 없이 펫이 켜져요. 이 폴더를 옮기면 바로가기를 다시 만들어야 해요.

### B-2. 설치 파일로 만들어서 설치

```bash
pnpm dist         # Windows: dist/big-star-pet Setup.exe / macOS: dist/big-star-pet.dmg
```

- **Windows**: `dist/big-star-pet Setup.exe`를 실행하고 위 **A**의 2번부터 따라 해요.
- **macOS**:
  1. `dist/big-star-pet.dmg`를 열고 **big-star-pet**을 응용 프로그램 폴더로 끌어요.
  2. 응용 프로그램 폴더에서 big-star-pet을 **우클릭 → 열기 → 열기** (처음 한 번만, 서명 안 된 앱이라서)
  3. 메뉴 막대에 펫 아이콘이 생기고 화면에 펫이 나타나요. (Dock에는 안 보여요)
  4. 펫을 **우클릭(또는 Ctrl+클릭) → 설정 → Claude Code 연결 (hooks 설치)** 체크
  5. 켜져 있던 Claude Code는 껐다가 다시 켜요.
  6. 처음 알림이 올 때 알림 허용을 물어보면 **허용**

> **B-1로 쓰다가 B-2로 바꿀 때**: 켜져 있는 펫을 먼저 끄고 설치해요. 그다음 메뉴의 `Claude Code 연결`이 이미 체크되어 있으면 **껐다가 다시 켜요.**
> 그래야 Claude Code가 소스 폴더가 아니라 설치한 앱과 연결돼요.

### 다른 사람에게 줄 zip 만들기

`pnpm dist`는 설치 파일만 만들어요. zip이 필요하면 이어서 한 번 더 실행해요.

```bash
pnpm dist
pnpm release
```

`dist` 폴더에 두 개가 생겨요.

- `big-star-pet-<버전>.zip`: 설치 파일과 안내문. 보통 이것을 주면 돼요.
- `big-star-pet-<버전>-source.zip`: 소스 코드. macOS를 쓰거나 직접 만들 사람용이에요.

---

## 잘 안 될 때

- 펫이 반응하지 않으면: Claude Code를 껐다 켰는지 확인 → 소스 폴더에서 `pnpm run check` 실행하면 무엇이 문제인지 알려줘요.
- 채팅 창에서 `"claude" 명령을 찾지 못했어요`: 터미널에서 `claude`가 실행되는지 확인해요.
- `pnpm install`이 Electron 다운로드에서 실패하면: 네트워크 확인 후 `pnpm install`을 한 번 더 실행해요.

## 지우는 법

1. **먼저** 펫 우클릭 → 설정 → **Claude Code 연결 체크 해제** (B-1로 썼다면 `pnpm run remove`)
   - 이걸 안 하면 Claude Code가 없어진 파일을 실행하려다 hook 오류를 보여줘요.
2. 앱 삭제 — Windows: 설정 → 앱 → big-star-pet 제거 / macOS: 응용 프로그램에서 휴지통으로 / B-1: 폴더 삭제
3. 펫 설정까지 지우려면 홈 폴더의 `.big-star-pet` 폴더 삭제
