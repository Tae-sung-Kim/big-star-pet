// Next instruction left in the chat window: the session's Stop hook hands it to Claude (SPEC 5-8). One file per session.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJsonAtomic } from './files';
import { paths } from './paths';

const safe = (id: string): boolean => /^[\w-]+$/.test(id);
const file = (id: string): string => join(paths.next(), `${id}.json`);

export function readNext(id: string): string {
  const text = safe(id) ? readJson(file(id)) : null;
  return typeof text === 'string' ? text : '';
}

/** Adds to what is already waiting; '' cancels all of it. */
export function setNext(id: string, text: string): void {
  if (!safe(id)) return;
  if (text) writeJsonAtomic(file(id), [readNext(id), text].filter(Boolean).join('\n'));
  else rmSync(file(id), { force: true });
}

/** Removed before it is used, so it can never run twice. */
export function takeNext(id: string): string {
  const text = readNext(id);
  if (text) rmSync(file(id), { force: true });
  return text;
}

export const clearNext = (): void => rmSync(paths.next(), { recursive: true, force: true });
