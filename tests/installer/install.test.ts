import {
  chmodSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installHooks } from '../../src/installer/install';

// Everything runs against a temp CLAUDE_CONFIG_DIR — never the real ~/.claude.
let dir: string;
const HOOK = 'D:/dev/big-star-pet/out/hook/index.cjs';
const settingsFile = () => join(dir, 'settings.json');
const read = () => JSON.parse(readFileSync(settingsFile(), 'utf8'));
const backups = () => readdirSync(dir).filter((f) => f.startsWith('settings.json.bak-'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pet-claude-'));
  vi.stubEnv('CLAUDE_CONFIG_DIR', dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe('installHooks', () => {
  it('creates settings.json when missing (no backup needed)', () => {
    const r = installHooks({ hookPath: HOOK });
    expect(r.ok).toBe(true);
    expect(Object.keys(read().hooks)).toHaveLength(11);
    expect(backups()).toHaveLength(0);
    expect(r.lines.join('\n')).toContain('껐다 다시 켜야');
  });

  it('backs up an existing file before changing it', () => {
    writeFileSync(settingsFile(), JSON.stringify({ model: 'opus' }));
    installHooks({ hookPath: HOOK, now: new Date('2026-01-02T03:04:05.678Z') });
    expect(backups()).toEqual(['settings.json.bak-2026-01-02T03-04-05-678Z']);
    expect(JSON.parse(readFileSync(join(dir, backups()[0] ?? ''), 'utf8'))).toEqual({ model: 'opus' });
    expect(read().model).toBe('opus');
  });

  it('makes no new backup when nothing changes', () => {
    writeFileSync(settingsFile(), '{}');
    installHooks({ hookPath: HOOK, now: new Date('2026-01-01') });
    const r = installHooks({ hookPath: HOOK, now: new Date('2026-01-02') });
    expect(r.ok).toBe(true);
    expect(backups()).toHaveLength(1);
  });

  it.skipIf(process.platform === 'win32')('keeps a private settings.json private', () => {
    writeFileSync(settingsFile(), '{}');
    chmodSync(settingsFile(), 0o600);
    installHooks({ hookPath: HOOK });
    expect(statSync(settingsFile()).mode & 0o777).toBe(0o600);
  });

  it('refuses broken JSON and changes nothing', () => {
    writeFileSync(settingsFile(), '{ broken');
    const r = installHooks({ hookPath: HOOK });
    expect(r.ok).toBe(false);
    expect(readFileSync(settingsFile(), 'utf8')).toBe('{ broken');
    expect(backups()).toHaveLength(0);
  });

  it('refuses a non-object settings file', () => {
    writeFileSync(settingsFile(), '[1,2]');
    expect(installHooks({ hookPath: HOOK }).ok).toBe(false);
    expect(readFileSync(settingsFile(), 'utf8')).toBe('[1,2]');
  });

  it('treats an empty file as {}', () => {
    writeFileSync(settingsFile(), '  \n');
    expect(installHooks({ hookPath: HOOK }).ok).toBe(true);
    expect(Object.keys(read().hooks)).toHaveLength(11);
  });

  it('remove keeps other hooks and drops empty hooks key', () => {
    writeFileSync(
      settingsFile(),
      JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo' }] }] } }),
    );
    installHooks({ hookPath: HOOK });
    installHooks({ remove: true });
    expect(read()).toEqual({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo' }] }] } });

    writeFileSync(settingsFile(), JSON.stringify({ model: 'x' }));
    installHooks({ hookPath: HOOK });
    installHooks({ remove: true });
    expect(read()).toEqual({ model: 'x' });
  });

  it('restores the statusLine v1 replaced, from the oldest backup', () => {
    const pet = { type: 'command', command: 'node "D:/claude-pet/statusline.js"' };
    writeFileSync(
      join(dir, 'settings.json.bak-2025-01-01T00-00-00-000Z'),
      JSON.stringify({ statusLine: { type: 'command', command: 'mine' } }),
    );
    writeFileSync(join(dir, 'settings.json.bak-2025-02-01T00-00-00-000Z'), JSON.stringify({ statusLine: pet }));
    writeFileSync(join(dir, 'settings.json.bak-2025-03-01T00-00-00-000Z'), '{ broken');
    writeFileSync(settingsFile(), JSON.stringify({ statusLine: pet }));
    const r = installHooks({ hookPath: HOOK });
    expect(read().statusLine).toEqual({ type: 'command', command: 'mine' });
    expect(r.lines.join('\n')).toContain('statusLine 복원');
  });

  it('removes the pet statusLine when no backup has another one', () => {
    const pet = { type: 'command', command: 'node "D:/claude-pet/statusline.js"' };
    writeFileSync(settingsFile(), JSON.stringify({ statusLine: pet }));
    installHooks({ hookPath: HOOK });
    expect('statusLine' in read()).toBe(false);
  });

  it('never touches a non-pet statusLine', () => {
    writeFileSync(settingsFile(), JSON.stringify({ statusLine: { type: 'command', command: 'mine' } }));
    installHooks({ hookPath: HOOK });
    installHooks({ remove: true });
    expect(read().statusLine).toEqual({ type: 'command', command: 'mine' });
  });

  it('requires a hook path to install', () => {
    expect(installHooks({}).ok).toBe(false);
    expect(existsSync(settingsFile())).toBe(false);
  });
});
