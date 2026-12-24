---
description: 기능 하나를 reference(v1)·SPEC과 비교해서 빠진 것/다른 것 찾기
argument-hint: "<기능 이름 예: 리액션, Code 탭, 메뉴, 혼잣말>"
---
"$ARGUMENTS" 기능을 비교해줘.

1. `docs/SPEC.md`에서 해당 절을 찾아.
2. `reference/`(v1)에서 그 기능 코드를 찾아.
3. 지금 `src/` 구현을 읽어.
4. 표로 정리해: 항목 | SPEC | v1 | 지금 | 판정(같음/빠짐/다름).
5. 빠졌거나 다른 것만 목록으로 정리하고, 고칠지 물어봐. 바로 고치지는 마.
