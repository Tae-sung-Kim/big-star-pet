// pnpm run demo: plays every state (3.5s each) so the pet can be checked without Claude Code.
import { writeJsonAtomic } from '../src/shared/files';
import { paths } from '../src/shared/paths';
import type { PetState, PetStateName } from '../src/shared/types';

const STEPS: [PetStateName, string][] = [
  ['thinking', '생각 중'],
  ['working', '파일 읽는 중'],
  ['working', '코드 고치는 중'],
  ['error', '어라, 뭔가 실패했어요'],
  ['working', '명령어 실행 중'],
  ['waiting', '허락해 주셔야 해요!'],
  ['working', '테스트 돌리는 중'],
  ['done', '끝났어요! 확인해 보세요'],
  ['sleep', '수고하셨어요, 잘 자요~'],
  ['idle', '데모 끝!'],
];

let i = 0;
function next(): void {
  const step = STEPS[i++];
  if (!step) {
    console.log('✔ 데모 끝');
    return;
  }
  const [state, message] = step;
  const s: PetState = {
    state,
    message,
    event: 'demo',
    tool: '',
    project: '',
    session: '',
    reaction: '',
    ts: Date.now(),
  };
  writeJsonAtomic(paths.state(), s);
  console.log(`→ ${state}: ${message}`);
  setTimeout(next, 3500);
}
next();
