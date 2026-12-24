import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { writeJsonAtomic } from '../../src/shared/files';
import { paths } from '../../src/shared/paths';
import { publishState, takeStates } from '../../src/shared/states';
import type { PetState } from '../../src/shared/types';

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'pet-states-'));
  vi.stubEnv('BIG_STAR_PET_HOME', home);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

const stop = (session: string, ts: number): PetState => ({
  state: 'done',
  message: '',
  event: 'Stop',
  tool: '',
  project: '',
  session,
  reaction: '',
  ts,
});

it('delivers every signal once, oldest first', () => {
  writeJsonAtomic(paths.appPid(), process.pid);
  for (const [s, ts] of [
    ['b', 1002],
    ['a', 1001],
    ['c', 1003],
  ] as const)
    publishState(stop(s, ts));
  expect(takeStates().map((s) => s.session)).toEqual(['a', 'b', 'c']);
  expect(takeStates()).toEqual([]);
  expect(readdirSync(paths.events())).toEqual([]);
});

it('does not pile up files while the app is off', () => {
  publishState(stop('a', 1));
  expect(existsSync(paths.events())).toBe(false);
  expect(existsSync(paths.state())).toBe(true);
});
