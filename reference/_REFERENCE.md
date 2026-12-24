# reference/ — v1 (수정 금지)

실제로 쓰던 v1 전체 코드. 동작 확인용 정답지.

| 파일 | 내용 | v2에서 옮길 곳 |
|---|---|---|
| hook.js | 이벤트 → 상태, 도구 문구, 리액션, sessions.json | src/hook/* |
| install-hooks.js | settings.json 병합, statusLine 복원 | src/installer/settings.ts, install.ts |
| check.js | 연결 검사 | src/installer/check.ts |
| transcript.js | 대화 목록, 꼬리 읽기, 따라가기, JSONL 파싱 | src/main/transcript.ts |
| main.js | 창, 메뉴, 트레이, 폴링, 질문, 알림, 채팅창 | src/main/* (기능별로 쪼개기) |
| preload.js | petApi | src/preload/index.ts |
| index.html / style.css / renderer.js | 펫 화면, SVG 6종, 애니메이션, 혼잣말 | src/renderer/pet/* (SVG는 skins/*.svg로 분리) |
| chat.html / chat.css / chat.js | 채팅창 | src/renderer/chat/* |
| demo.js, command.js | 데모, show/hide | scripts/* |
| make-shortcut.js | 바로가기 (v2에선 설치 파일 + setLoginItemSettings로 대체) | 옮기지 않음 |

v1에 남아 있는 안 쓰는 것 (옮기지 말 것):
- `ask-folder`, `chat-reset-position` 채널, `askCwd` 설정, `generalTarget`
- style.css의 `.grip*`, `.resume-btn`, `#info`, `.state-tired` 관련 규칙
- `#chat` 관련 규칙 중 펫 창용(`body.chat ...`) 잔재
