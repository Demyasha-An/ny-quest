import test from 'node:test';
import assert from 'node:assert/strict';
import { riddleFor } from '../../src/ui/riddle.ts';

test('загадки не повторяются в течение кампании, у каждой есть ответ', () => {
  const seen = new Set<string>();
  for (let day = 0; day < 10; day++) {
    const date = new Date(Date.UTC(2026, 11, 30 + day)).toISOString().slice(0, 10);
    const [question, choices, index, explanation] = riddleFor(date);
    assert.ok(!seen.has(question));
    seen.add(question);
    assert.equal(new Set(choices).size, 3);
    assert.ok(choices[index] && explanation);
  }
});
