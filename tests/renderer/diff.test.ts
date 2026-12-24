import { expect, it } from 'vitest';
import { diffLines } from '../../src/renderer/chat/diff';

it('diffLines drops the header and marks lines', () => {
  const d = 'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n same\n-old\r\n+new\n';
  expect(diffLines(d).map((l) => l.kind)).toEqual(['hunk', 'same', 'del', 'add']);
  expect(diffLines(d)[2]?.text).toBe('-old');
  expect(diffLines('diff --git a/x b/x\nBinary files a/x and b/x differ\n')).toHaveLength(1);
  expect(diffLines('')).toEqual([]);
});
