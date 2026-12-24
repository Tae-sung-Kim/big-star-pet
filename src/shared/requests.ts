// Permission requests shared by the waiting hook and the pet app (SPEC 3-6).
// One file per request, so several Claude Code sessions never overwrite each other (state.json has a single slot).
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from './files';
import { paths } from './paths';
import { type PermissionAnswer, type PermissionCard, WAIT_MS } from './types';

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
    if ((!r.work && now - r.ts > WAIT_MS) || !alive(r.pid)) {
      try {
        removeRequest(id);
      } catch {
        // locked: next call deletes it
      }
    } else if (!existsSync(answerFile(id))) out.push(r);
  }
  return out.sort((a, b) => a.ts - b.ts);
}

/** Only answers a request that is still pending, so `id` can't point at another file. */
export function answerRequest(id: string, answer: PermissionAnswer, now: number): boolean {
  if (!listRequests(now).some((r) => r.id === id)) return false;
  writeJsonAtomic(answerFile(id), answer);
  return true;
}

/** Closes a card without answering: its hook ends silently and the terminal prompt stays. */
export function dismissRequest(id: string, now: number): boolean {
  if (!listRequests(now).some((r) => r.id === id)) return false;
  removeRequest(id);
  return true;
}

/** Checks an answer from outside (the pet window, or a file). */
export function parseAnswer(raw: unknown): PermissionAnswer | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as { behavior?: unknown; always?: unknown; answers?: unknown; message?: unknown };
  if (a.behavior === 'deny') return { behavior: 'deny', message: typeof a.message === 'string' ? a.message : '' };
  if (a.behavior !== 'allow') return null;
  const answers = a.answers && typeof a.answers === 'object' ? Object.entries(a.answers) : [];
  if (!answers.every(([, v]) => typeof v === 'string')) return null;
  return {
    behavior: 'allow',
    always: a.always === true,
    ...(answers.length ? { answers: Object.fromEntries(answers) } : {}),
  };
}

export const readAnswer = (id: string): PermissionAnswer | null => parseAnswer(readJson(answerFile(id)));
