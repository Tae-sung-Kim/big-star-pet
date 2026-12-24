import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG, loadConfig, normalizeConfig, saveConfig } from '../../src/shared/config';

describe('normalizeConfig', () => {
  it('fills defaults from nothing or junk', () => {
    expect(normalizeConfig(undefined)).toEqual(DEFAULT_CONFIG);
    expect(normalizeConfig('junk')).toEqual(DEFAULT_CONFIG);
    expect(normalizeConfig([1])).toEqual(DEFAULT_CONFIG);
  });

  it('keeps saved values', () => {
    const c = normalizeConfig({ x: 10, y: 20, character: 'poop', fun: false, chatW: 500 });
    expect(c).toMatchObject({ x: 10, y: 20, character: 'poop', fun: false, chatW: 500, chatter: true });
  });

  it('falls back to tofu for an unknown character', () => {
    expect(normalizeConfig({ character: 'dragon' }).character).toBe('tofu');
  });

  it('cleans the pet name', () => {
    expect(normalizeConfig({ petName: '  큰\n별  이 ' }).petName).toBe('큰 별 이');
    expect(normalizeConfig({ petName: '⭐'.repeat(20) }).petName).toBe('⭐'.repeat(12));
    expect(normalizeConfig({ petName: 3 }).petName).toBe('');
  });

  it('clamps petScale to 0.4 ~ 1.4', () => {
    expect(normalizeConfig({ petScale: 9 }).petScale).toBe(1.4);
    expect(normalizeConfig({ petScale: 0.1 }).petScale).toBe(0.4);
    expect(normalizeConfig({ petScale: 'big' }).petScale).toBe(0.75);
    expect(normalizeConfig({ petScale: 1 }).petScale).toBe(1);
  });

  it('replaces wrongly typed values with defaults', () => {
    const c = normalizeConfig({ fun: 'yes', x: 'left', chatH: null });
    expect(c.fun).toBe(true);
    expect(c.x).toBeNull();
    expect(c.chatH).toBe(560);
  });
});

describe('loadConfig / saveConfig', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pet-cfg-'));
    vi.stubEnv('BIG_STAR_PET_HOME', dir);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it('round-trips through config.json', () => {
    expect(loadConfig()).toEqual(DEFAULT_CONFIG);
    saveConfig({ ...DEFAULT_CONFIG, character: 'sock' });
    expect(JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')).character).toBe('sock');
    expect(loadConfig().character).toBe('sock');
  });
});
