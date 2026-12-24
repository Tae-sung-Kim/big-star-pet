#!/usr/bin/env node
// Control the running pet from a terminal:
//   pnpm run show | pnpm run hide | pnpm run toggle | pnpm run reset
const fs = require('fs');
const path = require('path');
const os = require('os');

const cmd = process.argv[2] || 'show';
const dir = path.join(os.homedir(), '.claude-pet');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, 'command.json'), JSON.stringify({ cmd, ts: Date.now() }));
console.log(`→ 펫에게 "${cmd}" 보냄 (펫이 켜져 있어야 반응함)`);
