export interface DiffLine {
  kind: 'add' | 'del' | 'hunk' | 'same';
  text: string;
}

/** `git diff` of one file → lines to show. The file header is dropped; a binary file has only its notice. */
export function diffLines(diff: string): DiffLine[] {
  const lines = diff.replace(/\r?\n$/, '').split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith('@@'));
  if (start < 0)
    return lines.some((l) => l.startsWith('Binary files')) ? [{ kind: 'hunk', text: '글자 파일이 아니에요' }] : [];
  return lines.slice(start).map((text) => ({
    kind: text.startsWith('@@') ? 'hunk' : text.startsWith('+') ? 'add' : text.startsWith('-') ? 'del' : 'same',
    text,
  }));
}
