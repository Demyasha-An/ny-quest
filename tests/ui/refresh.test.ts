import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beforeStart, mskDate, needsRefresh } from '../../src/ui/refresh.ts';

test('mskDate считает дату по МСК', () => {
  assert.equal(mskDate(Date.parse('2027-01-01T20:59:59Z')), '2027-01-01');
  assert.equal(mskDate(Date.parse('2027-01-01T21:00:00Z')), '2027-01-02');
});

test('needsRefresh срабатывает только после смены суток', () => {
  const now = Date.parse('2027-01-02T10:00:00Z');
  assert.equal(needsRefresh('2027-01-02', now), false);
  assert.equal(needsRefresh('2027-01-01', now), true);
});

test('beforeStart: только до даты старта и только при неактивной кампании', () => {
  const base = { campaignActive: false, startDate: '2026-12-31' };
  assert.equal(beforeStart({ ...base, today: '2026-12-30' }), true);
  assert.equal(beforeStart({ ...base, today: '2026-12-31' }), false);
  assert.equal(beforeStart({ ...base, today: '2027-01-05' }), false);
  assert.equal(beforeStart({ ...base, today: '2026-12-30', campaignActive: true }), false);
});
