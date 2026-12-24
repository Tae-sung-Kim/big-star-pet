#!/usr/bin/env node
// Adds (or removes with --remove) the pet hooks in ~/.claude/settings.json
// Works on macOS and Windows. Makes a backup before changing anything.
const fs = require('fs');
const path = require('path');
const os = require('os');

const REMOVE = process.argv.includes('--remove');
const settingsDir = path.join(os.homedir(), '.claude');
const settingsPath = path.join(settingsDir, 'settings.json');
const hookPath = path.join(__dirname, 'hook.js').replace(/\\/g, '/');
const command = `node "${hookPath}"`;

// events that every recent Claude Code version knows
const EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'SessionEnd',
];
const NEEDS_MATCHER = new Set(['PreToolUse', 'PostToolUse']);

const isOurs = (h) => typeof h?.command === 'string' && /claude-pet/.test(h.command) && /hook\.js/.test(h.command);

let settings = {};
if (fs.existsSync(settingsPath)) {
  const raw = fs.readFileSync(settingsPath, 'utf8');
  try {
    settings = raw.trim() ? JSON.parse(raw) : {};
  } catch (e) {
    console.error(`✖ ${settingsPath} 가 올바른 JSON이 아니라서 건드리지 않았어. 먼저 고쳐줘.`);
    process.exit(1);
  }
  const backup = `${settingsPath}.bak-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  fs.copyFileSync(settingsPath, backup);
  console.log(`• 백업: ${backup}`);
} else {
  fs.mkdirSync(settingsDir, { recursive: true });
}

settings.hooks = settings.hooks || {};

// remove our old entries first (so running setup twice is safe)
for (const ev of Object.keys(settings.hooks)) {
  const groups = Array.isArray(settings.hooks[ev]) ? settings.hooks[ev] : [];
  const cleaned = groups
    .map((g) => ({ ...g, hooks: (g.hooks || []).filter((h) => !isOurs(h)) }))
    .filter((g) => g.hooks.length > 0);
  if (cleaned.length) settings.hooks[ev] = cleaned;
  else delete settings.hooks[ev];
}

if (!REMOVE) {
  for (const ev of EVENTS) {
    const group = { hooks: [{ type: 'command', command, timeout: 5 }] };
    if (NEEDS_MATCHER.has(ev)) group.matcher = '*';
    settings.hooks[ev] = [...(settings.hooks[ev] || []), group];
  }
}

if (Object.keys(settings.hooks).length === 0) delete settings.hooks;

// statusLine: the pet no longer uses it.
// If an older pet version replaced your statusLine, put your original back.
const isPetStatus = (sl) => sl && typeof sl.command === 'string' && /claude-pet/.test(sl.command);
if (isPetStatus(settings.statusLine)) {
  let original;
  let found = false;
  const backups = fs.readdirSync(settingsDir).filter((f) => f.startsWith('settings.json.bak-')).sort();
  for (const b of backups) {
    try {
      const old = JSON.parse(fs.readFileSync(path.join(settingsDir, b), 'utf8'));
      if (!isPetStatus(old.statusLine)) { original = old.statusLine; found = true; break; }
    } catch (_) {}
  }
  if (found && original) {
    settings.statusLine = original;
    console.log(`• 원래 쓰던 statusLine 복원: ${original.command}`);
  } else {
    delete settings.statusLine;
    console.log('• 펫이 바꿨던 statusLine 제거');
  }
}

fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');

if (REMOVE) {
  console.log(`✔ 펫 hooks 제거 완료: ${settingsPath}`);
} else {
  console.log(`✔ 펫 hooks 설치 완료: ${settingsPath}`);
  console.log(`  hook 명령: ${command}`);
  console.log('  → 이미 켜져 있는 Claude Code는 껐다 다시 켜야 적용돼.');
}
