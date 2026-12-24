// Permission requests shared by the waiting hook and the pet app (SPEC 3-6).
// One file per request, so several Claude Code sessions never overwrite each other (state.json has a single slot).
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from './files';
import { paths } from './paths';
import type { PermissionBehavior, PermissionCard } from './types';

export const WAIT_MS = 60_000;

const file = (id: string): string => join(paths.requests(), `${id}.json`);
const answerFile = (id: string): string => join(paths.requests(), `${id}.answer`);

function alive(pid: unknown): boolean {
  if (typeof pid !== 'number') return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'; // exists, but not ours
  }
}

/** Is the pet app there to answer? It writes its pid on start. */
export const petRunning = (): boolean => alive(readJson(paths.appPid()));

export const addRequest = (r: PermissionCard): void => writeJsonAtomic(file(r.id), r);
export const hasRequest = (id: string): boolean => existsSync(file(id));

export function removeRequest(id: string): void {
  rmSync(file(id), { force: true });
  rmSync(answerFile(id), { force: true });
}

/** Unanswered requests, oldest first. Leftovers of killed hooks are deleted. */
export function listRequests(now: number): PermissionCard[] {
  let names: string[];
  try {
    names = readdirSync(paths.requests());
  } catch {
    return []; // no request yet
  }
  const out: PermissionCard[] = [];
  for (const n of names) {
    if (!n.endsWith('.json')) continue;
    const id = n.slice(0, -'.json'.length);
    const r = readJson(file(id)) as PermissionCard | null;
    if (!r) continue; // just removed
    if (now - r.ts > WAIT_MS || !alive(r.pid)) removeRequest(id);
    else if (!existsSync(answerFile(id))) out.push(r);
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Only answers a request that is still pending, so `id` can't point at another file. */
export function answerRequest(id: string, behavior: PermissionBehavior, now: number): boolean {
  if (!listRequests(now).some((r) => r.id === id)) return false;
  writeJsonAtomic(answerFile(id), behavior);
  return true;
}

export function readAnswer(id: string): PermissionBehavior | null {
  const a = readJson(answerFile(id));
  return a === 'allow' || a === 'deny' ? a : null;
}
