import test from 'node:test';
import assert from 'node:assert/strict';
import { demoRating } from '../../src/ui/demo-rating.ts';

test('демо-таблица содержит 20 упорядоченных мест и выделенный пример игрока', () => {
  const { top, me, total } = demoRating();
  assert.equal(total, 20);
  assert.equal(top.length, total);
  assert.ok(me);
  assert.equal(top[me.place - 1], me);
  assert.equal(me.name, 'Вы');
  for (const [i, row] of top.entries()) {
    assert.equal(row.place, i + 1);
    if (i) assert.ok(top[i-1]!.catches >= row.catches);
  }
});
