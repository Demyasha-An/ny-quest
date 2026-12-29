import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEvent, availableChoices, createInitialState, currentScene, migrateState, questStatuses, rewardEligibility,
  validateContent,
} from '../../src/core/index.ts';
import type { Content, GameEvent, GameState } from '../../src/core/index.ts';
import { content, demo } from './fixture.ts';

const initial = createInitialState(demo);

function sendWith(base: Content, state: GameState, event: GameEvent) {
  const before = structuredClone(state);
  const response = applyEvent(base, state, event);
  assert.deepEqual(state, before);
  assert.ok(response.ok);
  assert.notEqual(response.state, state);
  return response;
}

function errorWith(base: Content, state: GameState, event: GameEvent, code: string) {
  assert.deepEqual(applyEvent(base, state, event), { ok: false, error: code });
}

function send(state: GameState, event: GameEvent) {
  return sendWith(demo, state, event);
}

function error(state: GameState, event: GameEvent, code: string) {
  errorWith(demo, state, event, code);
}

function start(questId: string, state = initial) {
  return send(state, { type: 'start', questId }).state;
}

function choose(state: GameState, choiceId: string) {
  return send(state, { type: 'choose', choiceId });
}

function play(state: GameState, questId: string, choices: string[]) {
  let current = start(questId, state);
  let last = send(current, { type: 'choose', choiceId: choices[0]! });
  for (const id of choices.slice(1)) last = choose(last.state, id);
  return last;
}

test('начало, выбор, переход и ошибки', () => {
  assert.equal(currentScene(demo, initial), null);
  assert.deepEqual(availableChoices(demo, initial), []);
  error(initial, { type: 'choose', choiceId: 'warm' }, 'not_in_scene');
  error(initial, { type: 'missing' } as unknown as GameEvent, 'unknown_event');
  error(initial, { type: 'start', questId: 'nope' }, 'unknown_quest');
  error(initial, { type: 'start', questId: 'second' }, 'quest_locked');

  const one = start('first');
  assert.equal(currentScene(demo, one)?.id, 'one');
  assert.equal(one.questId, 'first');
  assert.deepEqual(one.quests, { first: { runs: 0, secret: 0 } });
  error(one, { type: 'choose', choiceId: 'good' }, 'unknown_choice');

  const two = choose(one, 'time');
  assert.equal(two.state.sceneId, 'two');
  assert.deepEqual(two.state.stats, { warmth: 0, time: 2, wit: 0 });
  assert.equal(two.result.sparksGained, 10);
  error(two.state, { type: 'choose', choiceId: 'good' }, 'choice_locked');

  const kind = choose(one, 'kind');
  assert.ok(kind.result.secretAdvanced);
  assert.deepEqual(kind.state.quests.first, { runs: 0, secret: 1 });
  // Новый забег сбрасывает показатели и цепочку, но не число завершённых забегов.
  assert.deepEqual(start('first', kind.state), { ...one, sparks: 12, quests: { first: { runs: 0, secret: 0 } } });
});

test('золотой маршрут: секретная концовка и открытие следующего квеста', () => {
  const { state, result } = play(initial, 'first', ['kind', 'secret']);
  assert.deepEqual(state, {
    contentVersion: 2, questId: 'first', sceneId: null, stats: { warmth: 0, time: 0, wit: 2 },
    sparks: 127, endings: ['first_secret'], quests: { first: { runs: 1, secret: 1 } }, runs: 1,
    lastEndingId: 'first_secret', daily: { lastDate: null, streak: 0, days: 0 }, referrals: 0,
  });
  assert.equal(result.ending?.id, 'first_secret');
  assert.ok(result.finished && result.newEnding && !result.questCompleted);
  // Последний выбор: 10 за выбор, 80 за концовку и 25 за первую находку.
  assert.equal(result.sparksGained, 115);
  assert.equal(result.unlockedQuest, 'second');
});

test('повтор: выборы без искр, повторная концовка, приглашение и подарок', () => {
  const referral = send(initial, { type: 'referral' });
  assert.equal(referral.state.referrals, 1);
  assert.equal(referral.result.sparksGained, 30);
  const gift = send(referral.state, { type: 'claimDaily', date: '2026-12-30', day: 1 });
  const first = play(gift.state, 'first', ['kind', 'secret']);
  const second = play(first.state, 'first', ['kind', 'secret']);
  assert.equal(second.result.newEnding, false);
  assert.equal(second.result.sparksGained, 10);
  assert.equal(second.result.unlockedQuest, null);
  assert.equal(second.state.runs, 2);
  assert.deepEqual(second.state.endings, ['first_secret']);
  assert.deepEqual(second.state.quests.first, { runs: 2, secret: 1 });
  assert.deepEqual(second.state.daily, gift.state.daily);
  assert.equal(second.state.sparks, 30 + 20 + 127 + 10);
});

test('все концовки квеста и бонус за полное прохождение', () => {
  const routes = [['kind', 'secret'], ['wit', 'good'], ['time', 'fast'], ['warm', 'any']];
  const flags: [boolean, string | null][] = [];
  let state = initial;
  for (const route of routes) {
    const step = play(state, 'first', route);
    flags.push([step.result.questCompleted, step.result.unlockedQuest]);
    state = step.state;
  }
  assert.deepEqual(flags, [[false, 'second'], [false, null], [false, null], [true, null]]);
  assert.deepEqual(
    questStatuses(demo, state).map(s => [s.id, s.found, s.total, s.unlocked, s.completed]),
    [['first', 4, 4, true, true], ['second', 0, 1, true, false]],
  );
  const second = play(state, 'second', ['go']);
  assert.equal(second.result.ending?.id, 'second_end');
  assert.deepEqual(second.state.quests.second, { runs: 1, secret: 0 });
  assert.deepEqual(questStatuses(demo, initial).map(s => s.unlocked), [true, false]);
});

test('награды за искры', () => {
  assert.deepEqual(rewardEligibility(demo, initial), { basic: false, secret: false });
  const after = play(initial, 'first', ['kind', 'secret']).state;
  assert.deepEqual(rewardEligibility(demo, after), { basic: true, secret: false });
  assert.deepEqual(rewardEligibility(demo, { ...after, sparks: 300 }), { basic: true, secret: true });
});

test('подарки: календарная серия, предел бонуса и сброс', () => {
  let state = createInitialState(content);
  const dates = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01',
    '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-06'];
  for (const [i, date] of dates.entries()) {
    const { state: next, result } = sendWith(content, state, { type: 'claimDaily', date, day: i + 1 });
    assert.deepEqual(next.daily, { lastDate: date, streak: i === 7 ? 1 : i + 1, days: i + 1 });
    assert.deepEqual(result.gift, content.daily[i]);
    assert.equal(result.sparksGained, [20, 30, 40, 45, 60, 65, 75, 50][i]);
    assert.equal(next.sparks, state.sparks + result.sparksGained);
    state = next;
  }
});

test('подарки: повторы, прошлые и некорректные даты, неверный день', () => {
  const base = createInitialState(content);
  const event = { type: 'claimDaily', date: '2028-02-29', day: 1 } as const;
  const { state } = sendWith(content, base, event);
  errorWith(content, state, event, 'already_claimed');
  errorWith(content, state, { ...event, date: '2028-02-28' }, 'already_claimed');
  for (const date of ['2027-02-29', '2026-13-01', '2027-1-01', '2026-12-31T00:00Z']) {
    errorWith(content, base, { ...event, date }, 'bad_date');
  }
  for (const day of [0, 9, 1.5]) errorWith(content, base, { ...event, day }, 'bad_day');
});

test('перенос состояния первой версии', () => {
  const v1 = {
    contentVersion: 1, sceneId: 'home', stats: { warmth: 2, time: 0, wit: 0 }, sparks: 40,
    endings: ['warm', 'нет-такой'], secret: 1, runs: 1, lastEndingId: 'warm',
    daily: { lastDate: '2026-12-31', streak: 1, days: 1 }, referrals: 0,
  };
  const migrated = migrateState(content, v1);
  assert.equal(migrated.contentVersion, content.version);
  assert.equal(migrated.questId, 'tower');
  assert.equal(migrated.sceneId, 'home');
  assert.deepEqual(migrated.quests, { tower: { runs: 1, secret: 1 } });
  assert.deepEqual(migrated.endings, ['warm']);
  assert.ok(applyEvent(content, migrated, { type: 'choose', choiceId: 'skates' }).ok);

  assert.deepEqual(migrateState(content, 'мусор'), createInitialState(content));
  const broken = migrateState(content, { ...v1, sceneId: 'нет-такой' });
  assert.equal(broken.questId, null);
  assert.equal(broken.sceneId, null);
  const current = createInitialState(content);
  assert.deepEqual(migrateState(content, current), current);
});

test('весь набор квестов валиден, концовки уникальны', () => {
  assert.deepEqual(validateContent(content), []);
  assert.equal(content.quests.length, 20);
  const ids = content.quests.flatMap(quest => quest.endings.map(ending => ending.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const quest of content.quests) assert.equal(quest.endings.filter(ending => ending.secret).length, 1);
});
