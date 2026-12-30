import test from 'node:test';
import assert from 'node:assert/strict';
import { demoRating, trainingRating } from '../../src/ui/demo-rating.ts';

test('публичное демо доступно только до старта при открытом доступе', () => {
  const config = { startDate: '2027-01-02', today: '2027-01-01', openAccess: true };
  assert.equal(trainingRating(config), true);
  assert.equal(trainingRating({ ...config, openAccess: false }), false);
  assert.equal(trainingRating({ ...config, today: config.startDate }), false);
  assert.equal(trainingRating({ ...config, today: '2027-01-12' }), false);
});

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
