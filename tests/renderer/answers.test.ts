import { expect, it } from 'vitest';
import { collectAnswers } from '../../src/renderer/pet/answers';

const q = (question: string, multiSelect = false) => ({ question, options: [], multiSelect });

it('collectAnswers: one choice, typed text, several choices, unanswered', () => {
  const qs = [q('one'), q('typed'), q('many', true)];
  const picked = [
    { labels: ['A'], text: ' ' },
    { labels: [], text: ' 직접 ' },
    { labels: ['X', 'Y'], text: 'Z' },
  ];
  expect(collectAnswers(qs, picked)).toEqual({ one: 'A', typed: '직접', many: 'X, Y, Z' });
  expect(collectAnswers(qs, picked.slice(0, 2))).toBeNull();
  expect(collectAnswers([], [])).toEqual({}); // a plain permission card
});
