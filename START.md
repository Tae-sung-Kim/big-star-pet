# 시작하는 법

1. 이 폴더를 새 위치에 풀기 (예: `D:/dev/claude-pet-v2`). v1 폴더(`D:/claude-pet`)와 따로 두기.
2. VS Code로 이 폴더 열기 → 추천 확장 설치 (Claude Code, Biome, Vitest)
3. Claude Code 패널 열고 이렇게 입력:
   ```
   /next-phase
   ```
   → Phase 0(뼈대)부터 한 단계씩 진행하고, 끝나면 멈춰서 보고함
4. 보고 받은 "사람이 확인할 것"을 직접 확인한 뒤 다시 `/next-phase`
5. 중간에 쓸 수 있는 명령
   - `/status` 지금 어디까지 했는지
   - `/verify` 검사 돌리고 고치기
   - `/compare 리액션` 처럼 기능별로 v1과 비교

## 알아둘 것
- `pnpm run setup`(실제 Claude Code 설정 변경)은 Claude가 실행 전에 꼭 물어보게 해뒀음
- `reference/`는 수정 금지로 막아뒀음 (v1 정답지)
- 파일을 고칠 때마다 Biome이 자동으로 정리함 (마크다운 제외)
- v2를 테스트할 땐 v1 펫을 꺼두기 (같은 상태 파일을 같이 읽어서 둘 다 반응함)
- 단계 하나가 끝날 때마다 git 커밋해두면 되돌리기 쉬움
