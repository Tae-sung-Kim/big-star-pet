#!/usr/bin/env node
// Desktop shortcut + auto start (Windows / macOS)
//   pnpm run shortcut        -> desktop icon
//   pnpm run autostart       -> start pet when you log in
//   pnpm run autostart-off   -> stop auto start
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

const mode = process.argv[2] || 'desktop';
const appDir = __dirname;
const NAME = 'Claude Pet';

let electronBin;
try {
  electronBin = require('electron'); // returns the path to the Electron executable
} catch (_) {}
if (!electronBin || !fs.existsSync(electronBin)) {
  console.error('✖ Electron 실행 파일을 못 찾음. 먼저 "pnpm start"로 한 번 실행해서 Electron 다운로드를 끝내줘.');
  process.exit(1);
}

function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.status !== 0) {
    console.error(`✖ 실패: ${(r.stderr || r.error || '').toString().trim()}`);
    process.exit(1);
  }
  return (r.stdout || '').trim();
}

// ---------------- Windows ----------------
function windows() {
  const ps = (s) => s.replace(/'/g, "''");
  const folderOf = (which) => run('powershell', ['-NoProfile', '-Command', `[Environment]::GetFolderPath('${which}')`]);

  const makeLnk = (folder) => {
    const lnk = path.join(folder, `${NAME}.lnk`);
    const script = [
      `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${ps(lnk)}')`,
      `$s.TargetPath = '${ps(electronBin)}'`,
      `$s.Arguments = '"${ps(appDir)}"'`,
      `$s.WorkingDirectory = '${ps(appDir)}'`,
      `$s.IconLocation = '${ps(path.join(appDir, 'icon.ico'))}'`,
      `$s.Description = 'Claude Code desktop pet'`,
      `$s.Save()`,
    ].join('; ');
    run('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script]);
    return lnk;
  };

  if (mode === 'desktop') {
    console.log(`✔ 바탕화면 바로가기 생성: ${makeLnk(folderOf('Desktop'))}`);
    console.log('  → 더블클릭하면 터미널 없이 바로 펫이 켜짐');
  } else if (mode === 'startup') {
    console.log(`✔ 자동 실행 등록: ${makeLnk(folderOf('Startup'))}`);
    console.log('  → 다음 로그인부터 자동으로 켜짐');
  } else if (mode === 'startup-off') {
    const lnk = path.join(folderOf('Startup'), `${NAME}.lnk`);
    if (fs.existsSync(lnk)) fs.unlinkSync(lnk);
    console.log('✔ 자동 실행 해제');
  }
}

// ---------------- macOS ----------------
function mac() {
  const appPath = path.join(os.homedir(), 'Applications', `${NAME}.app`);
  const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  const shell = `${q(electronBin)} ${q(appDir)} > /dev/null 2>&1 &`;
  const ensureApp = () => {
    fs.mkdirSync(path.dirname(appPath), { recursive: true });
    if (fs.existsSync(appPath)) fs.rmSync(appPath, { recursive: true, force: true });
    run('osacompile', ['-o', appPath, '-e', `do shell script ${JSON.stringify(shell)}`]);
    // use the pet icon if sips/iconutil are available
    try {
      const iconset = path.join(os.tmpdir(), 'claudepet.iconset');
      fs.rmSync(iconset, { recursive: true, force: true });
      fs.mkdirSync(iconset);
      for (const s of [16, 32, 128, 256]) {
        spawnSync('sips', ['-z', String(s), String(s), path.join(appDir, 'icon.png'), '--out', path.join(iconset, `icon_${s}x${s}.png`)]);
      }
      spawnSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(appPath, 'Contents', 'Resources', 'applet.icns')]);
      spawnSync('touch', [appPath]);
    } catch (_) {}
    return appPath;
  };

  if (mode === 'desktop') {
    const app = ensureApp();
    const desk = path.join(os.homedir(), 'Desktop', `${NAME}.app`);
    try { fs.rmSync(desk, { recursive: true, force: true }); } catch (_) {}
    fs.symlinkSync(app, desk);
    console.log(`✔ 앱 생성: ${app}`);
    console.log(`✔ 바탕화면 바로가기: ${desk}`);
    console.log('  → 더블클릭하면 터미널 없이 바로 펫이 켜짐 (Launchpad / Spotlight 에서 "Claude Pet" 검색도 됨)');
  } else if (mode === 'startup') {
    const app = ensureApp();
    run('osascript', ['-e', `tell application "System Events" to make login item at end with properties {path:${JSON.stringify(app)}, hidden:false}`]);
    console.log('✔ 자동 실행 등록 (시스템 설정 → 일반 → 로그인 항목에서 확인 가능)');
  } else if (mode === 'startup-off') {
    spawnSync('osascript', ['-e', `tell application "System Events" to delete login item "${NAME}"`]);
    console.log('✔ 자동 실행 해제');
  }
}

if (process.platform === 'win32') windows();
else if (process.platform === 'darwin') mac();
else console.log('Windows / macOS 만 지원');
