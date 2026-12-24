import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Parsed JSON, or `fallback` if the file is missing or broken. */
export function readJson(file: string, fallback: unknown = null): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Write to a temp file then rename, so readers never see half-written JSON. */
export function writeJsonAtomic(file: string, data: unknown, indent?: number): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, indent));
  // Windows refuses the rename while another session or the app has the file open: keep trying briefly.
  const until = Date.now() + 100;
  for (;;) {
    try {
      renameSync(tmp, file);
      return;
    } catch (e) {
      if (Date.now() < until) continue;
      rmSync(tmp, { force: true });
      throw e;
    }
  }
}
