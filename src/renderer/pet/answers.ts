// AskUserQuestion answers picked on the card (SPEC 4-12). Pure.
import type { Question } from '@shared/types';

export interface Picked {
  labels: string[];
  /** typed instead of (one choice) or on top of (several choices) the options */
  text: string;
}

/** Question text → answer, the way Claude Code wants it. null while a question is still open. */
export function collectAnswers(questions: Question[], picked: Picked[]): Record<string, string> | null {
  const out: [string, string][] = [];
  for (const [i, q] of questions.entries()) {
    const { labels = [], text = '' } = picked[i] ?? {};
    const typed = text.trim();
    const all = q.multiSelect ? [...labels, typed] : [typed || (labels[0] ?? '')];
    const answer = all.filter(Boolean).join(', ');
    if (!answer) return null;
    out.push([q.question, answer]);
  }
  return Object.fromEntries(out);
}
