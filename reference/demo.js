#!/usr/bin/env node
// Plays through every state so you can check the pet without Claude Code.
// Run while the pet is open:  npm run demo
const fs = require('fs');
const path = require('path');
const os = require('os');

const DIR = path.join(os.homedir(), '.claude-pet');
const FILE = path.join(DIR, 'state.json');
fs.mkdirSync(DIR, { recursive: true });

const steps = [
  ['thinking', '생각 중'],
  ['working', '파일 읽는 중'],
  ['working', '코드 고치는 중'],
  ['error', '어라, 뭔가 실패했어'],
  ['working', '명령어 실행 중'],
  ['waiting', '허락해줘야 해!'],
  ['working', '테스트 돌리는 중'],
  ['done', '끝났어! 확인해봐'],
  ['sleep', '수고했어, 잘 자~'],
  ['idle', '데모 끝!'],
];

let i = 0;
function next() {
  if (i >= steps.length) return console.log('✔ 데모 끝');
  const [state, message] = steps[i++];
  fs.writeFileSync(FILE, JSON.stringify({ state, message, ts: Date.now() }));
  console.log(`→ ${state}: ${message}`);
  setTimeout(next, 3500);
}
next();
