import { closeSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** Parsed JSON, or `fallback` if the file is missing or broken. */
export function readJson(file: string, fallback: unknown = null): unknown {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function readBytes(file: string, start: number, length: number): Buffer {
  const fd = openSync(file, 'r');
  try {
    const buf = Buffer.alloc(length);
    const n = readSync(fd, buf, 0, length, start);
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

/** Write to a temp file then rename, so readers never see half-written JSON. `mode`: permissions of the new file. */
export function writeJsonAtomic(file: string, data: unknown, indent?: number, mode?: number): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, indent), { mode });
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
