import { homedir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claudeDir, paths, petHome } from '../../src/shared/paths';

afterEach(() => vi.unstubAllEnvs());

describe('paths', () => {
  it('defaults to the home folder', () => {
    vi.stubEnv('BIG_STAR_PET_HOME', '');
    vi.stubEnv('CLAUDE_CONFIG_DIR', '');
    expect(petHome()).toBe(join(homedir(), '.big-star-pet'));
    expect(claudeDir()).toBe(join(homedir(), '.claude'));
  });

  it('follows BIG_STAR_PET_HOME / CLAUDE_CONFIG_DIR at call time', () => {
    vi.stubEnv('BIG_STAR_PET_HOME', join('/tmp', 'pet'));
    vi.stubEnv('CLAUDE_CONFIG_DIR', join('/tmp', 'claude'));
    expect(paths.state()).toBe(join('/tmp', 'pet', 'state.json'));
    expect(paths.sessions()).toBe(join('/tmp', 'pet', 'sessions.json'));
    expect(paths.petSessions()).toBe(join('/tmp', 'pet', 'pet-sessions.json'));
    expect(paths.config()).toBe(join('/tmp', 'pet', 'config.json'));
    expect(paths.command()).toBe(join('/tmp', 'pet', 'command.json'));
    expect(paths.settings()).toBe(join('/tmp', 'claude', 'settings.json'));
    expect(paths.projects()).toBe(join('/tmp', 'claude', 'projects'));
  });
});
