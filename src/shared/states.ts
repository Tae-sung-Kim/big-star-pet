// Hook signals for the app. One file per signal: several sessions at once never overwrite each other.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from './files';
import { paths } from './paths';
import { petRunning } from './requests';
import type { PetState } from './types';

/** Queue it for the running app (it deletes what it reads) and keep it as the last signal in state.json. */
export function publishState(s: PetState): void {
  if (petRunning()) writeJsonAtomic(join(paths.events(), `${s.ts}-${process.pid}.json`), s);
  writeJsonAtomic(paths.state(), s);
}

/** Every signal since the last call, oldest first. */
export function takeStates(): PetState[] {
  let names: string[];
  try {
    names = readdirSync(paths.events());
  } catch {
    return []; // no signal yet
  }
  const out: PetState[] = [];
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    const file = join(paths.events(), n);
    const s = readJson(file) as PetState | null;
    try {
      rmSync(file, { force: true });
    } catch {
      continue; // still locked: next call takes it
    }
    if (s && typeof s.ts === 'number') out.push(s);
  }
  return out.sort((a, b) => a.ts - b.ts);
}
