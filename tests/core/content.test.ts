import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, migrateState, validateContent } from '../../src/core/index.ts';
import type { Content } from '../../src/core/index.ts';
import { content } from './fixture.ts';

test('набор валиден', () => {
  assert.deepEqual(validateContent(content), []);
  assert.equal(content.prizes.reduce((sum, prize) => sum + prize.count, 0), 20);
});

const invalid: Record<string, (c: Content) => void> = {
  'цель тапалки': c => { c.tapper.goal = 0; },
  'дни за цель': c => { c.tapper.days = 0; },
  'попытки в сутки': c => { c.game.attemptsPerDay = 11; },
  'длительность': c => { c.game.duration = 5; },
  'подарки': c => { c.game.gifts = 0; },
  'интервал бросков': c => { c.game.cooldownMs = 10; },
  'время полёта': c => { c.game.flightMs = 5000; },
  'зона поимки': c => { c.game.catchRadius.x = 2; },
  'очки за друга': c => { c.referral.inviter = 0; },
  'нет призов': c => { c.prizes = []; },
  'повторный id приза': c => { c.prizes[1]!.id = c.prizes[0]!.id; },
  'пересечение мест': c => { c.prizes[1]!.places = [1, 2]; },
  'число кодов не равно числу мест': c => { c.prizes[3]!.count = 5; },
  'неизвестный тип награды': c => { (c.prizes[0]!.benefit as { type: string }).type = 'traffic'; },
  'процент скидки': c => { (c.prizes[5]!.benefit as { percent: number }).percent = 101; },
};

for (const [name, change] of Object.entries(invalid)) {
  test(`ошибка контента: ${name}`, () => {
    const copy = structuredClone(content);
    change(copy);
    assert.ok(validateContent(copy).length > 0, name);
  });
}

test('состояние прошлой версии: квесты и искры отброшены, баллы и рефералы сохранены', () => {
  const old = {
    contentVersion: 5, questId: 'tower', sceneId: 'market', sparks: 480, earned: 900, endings: ['secret'],
    achievements: ['first-secret'], referrals: 3, clicker: { date: '2026-12-30', count: 400, unlocked: false },
  };
  assert.deepEqual(migrateState(content, old), { ...createInitialState(content), referrals: 3 });
  assert.equal(migrateState(content, 'broken').points, 0);
});

test('миграция чинит неверные поля и сохраняет текущие', () => {
  const current = {
    contentVersion: 8, points: 70, referrals: 2,
    tapper: { date: '2027-01-02', count: 5000, lastTap: 123, doneDate: '2027-01-02' },
    game: {
      date: '2027-01-02', attempts: 9, best: { catches: 12, at: 777 },
      round: { seed: 0, started: 1, date: '2027-01-02', gifts: 99, lastThrow: 5, catches: 99 },
    },
  };
  const state = migrateState(content, current);
  assert.equal(state.tapper.count, content.tapper.goal);
  assert.equal(state.game.attempts, content.game.attemptsPerDay);
  assert.deepEqual(state.game.best, { catches: 12, at: 777 });
  assert.equal(state.game.total, null);
  assert.equal(state.game.round, null);
  assert.equal(state.points, 70);
  const zero = migrateState(content, { game: { best: { catches: 0, at: 500 } } });
  assert.deepEqual(zero.game.best, { catches: 0, at: 500 });
  assert.equal(migrateState(content, { game: { best: { catches: 3, at: 0 } } }).game.best, null);
  assert.equal(migrateState(content, { game: { best: { catches: -1, at: 5 } } }).game.best, null);
  const active = migrateState(content, {
    ...current,
    game: { ...current.game, round: { seed: 5, started: 100, date: '2027-01-02', gifts: 99, lastThrow: 5, catches: 7 } },
  });
  assert.deepEqual(active.game.round, { seed: 5, started: 100, date: '2027-01-02', gifts: content.game.gifts, lastThrow: 5, catches: 7 });
  assert.equal(migrateState(content, { points: -5 }).points, 0);
});
