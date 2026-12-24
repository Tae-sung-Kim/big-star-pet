import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJson, writeJsonAtomic } from '../../src/shared/files';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'pet-files-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('writeJsonAtomic', () => {
  it('creates missing folders and writes JSON', () => {
    const f = join(dir, 'a', 'b', 'x.json');
    writeJsonAtomic(f, { a: 1 });
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual({ a: 1 });
  });

  it('replaces existing content and leaves no temp files', () => {
    const f = join(dir, 'x.json');
    writeJsonAtomic(f, { a: 1 });
    writeJsonAtomic(f, { a: 2 });
    expect(readJson(f, null)).toEqual({ a: 2 });
    expect(readdirSync(dir)).toEqual(['x.json']);
  });
});

describe('readJson', () => {
  it('returns the fallback for missing or broken files', () => {
    expect(readJson(join(dir, 'none.json'), { d: 1 })).toEqual({ d: 1 });
    const f = join(dir, 'bad.json');
    writeFileSync(f, '{oops');
    expect(readJson(f, 'fb')).toBe('fb');
  });
});
