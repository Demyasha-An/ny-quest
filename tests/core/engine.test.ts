import assert from 'node:assert/strict';
import test from 'node:test';
import {
  affordable, applyEvent, availableChoices, createInitialState, currentScene, holds, migrateState, purchase,
  questStatuses, validateContent,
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
  assert.deepEqual(one.quests, { first: { runs: 0, secret: 0, paid: [] } });
  error(one, { type: 'choose', choiceId: 'good' }, 'unknown_choice');

  const two = choose(one, 'time');
  assert.equal(two.state.sceneId, 'two');
  assert.deepEqual(two.state.stats, { warmth: 0, time: 2, wit: 0 });
  assert.equal(two.result.sparksGained, 10);
  error(two.state, { type: 'choose', choiceId: 'good' }, 'choice_locked');

  const kind = choose(one, 'kind');
  assert.ok(kind.result.secretAdvanced);
  assert.deepEqual(kind.state.quests.first, { runs: 0, secret: 1, paid: ['kind'] });
  // Новый забег сбрасывает показатели и цепочку, но не число завершённых забегов и не оплаченные выборы.
  assert.deepEqual(start('first', kind.state), {
    ...one, sparks: 12, earned: 12, quests: { first: { runs: 0, secret: 0, paid: ['kind'] } },
  });
});

test('рестарт квеста до концовки не оплачивает выборы повторно', () => {
  const first = choose(start('first'), 'kind');
  assert.equal(first.result.sparksGained, 12);
  const again = choose(start('first', first.state), 'kind');
  assert.equal(again.result.sparksGained, 0);
  assert.equal(again.state.sparks, first.state.sparks);
  assert.equal(again.state.earned, first.state.earned);
  // Другой выбор того же квеста ещё не оплачен.
  const other = choose(start('first', again.state), 'warm');
  assert.equal(other.result.sparksGained, 10);
  const repeat = choose(start('first', other.state), 'warm');
  assert.equal(repeat.result.sparksGained, 0);
  assert.deepEqual(repeat.state.quests.first, { runs: 0, secret: 0, paid: ['kind', 'warm'] });
});

test('золотой маршрут: секретная концовка и открытие следующего квеста', () => {
  const { state, result } = play(initial, 'first', ['kind', 'secret']);
  assert.deepEqual(state, {
    contentVersion: 2, questId: 'first', sceneId: null, stats: { warmth: 0, time: 0, wit: 2 },
    sparks: 147, earned: 147, endings: ['first_secret'], achievements: ['first-ending'],
    quests: { first: { runs: 1, secret: 1, paid: ['kind', 'secret'] } }, runs: 1,
    lastEndingId: 'first_secret', daily: { lastDate: null, streak: 0, days: 0 }, referrals: 0,
    auroraDay: null, auroraRound: null,
    clicker: { date: null, count: 0, lastTap: 0, unlocked: false },
    battle: initial.battle,
  });
  assert.equal(result.ending?.id, 'first_secret');
  assert.ok(result.finished && result.newEnding && !result.questCompleted);
  // Последний выбор: 10 за выбор, 80 за концовку, 25 за первую находку и 20 за достижение.
  assert.equal(result.sparksGained, 115 + 20);
  assert.deepEqual(result.achievements, [demo.achievements[0]]);
  assert.equal(result.unlockedQuest, 'second');
});

test('повтор: выборы без искр, повторная концовка, приглашение и подарок', () => {
  const referral = send(initial, { type: 'referral' });
  assert.equal(referral.state.referrals, 1);
  assert.equal(referral.result.sparksGained, 30);
  const gift = send(referral.state, { type: 'claimDaily', date: '2026-12-30', day: 1 });
  const first = play(gift.state, 'first', ['kind', 'secret']);
  const second = play(first.state, 'first', ['kind', 'secret']);
  assert.equal(first.state.sparks, 197);
  assert.equal(first.state.earned, 197);
  assert.deepEqual(first.state.achievements, ['first-ending']);
  assert.equal(second.result.newEnding, false);
  // 10 за повторную концовку и 50 за достижение за заработок (earned превысил 200).
  assert.equal(second.result.sparksGained, 10 + 50);
  assert.deepEqual(second.result.achievements, [demo.achievements[2]]);
  assert.equal(second.result.unlockedQuest, null);
  assert.equal(second.state.runs, 2);
  assert.deepEqual(second.state.endings, ['first_secret']);
  assert.deepEqual(second.state.quests.first, { runs: 2, secret: 1, paid: ['kind', 'secret'] });
  assert.deepEqual(second.state.achievements, ['first-ending', 'rich']);
  assert.deepEqual(second.state.daily, gift.state.daily);
  assert.equal(second.state.sparks, 30 + 20 + 147 + 60);
  assert.equal(second.state.earned, 30 + 20 + 147 + 60);
});

test('все концовки квеста и бонус за полное прохождение', () => {
  const routes = [['kind', 'secret'], ['wit', 'good'], ['time', 'fast'], ['warm', 'any']];
  const flags: [boolean, string | null][] = [];
  const steps: ReturnType<typeof play>[] = [];
  let state = initial;
  for (const route of routes) {
    const step = play(state, 'first', route);
    flags.push([step.result.questCompleted, step.result.unlockedQuest]);
    steps.push(step);
    state = step.state;
  }
  assert.deepEqual(flags, [[false, 'second'], [false, null], [false, null], [true, null]]);
  assert.deepEqual(steps[3]!.result.achievements, [demo.achievements[1]]);
  assert.deepEqual(
    questStatuses(demo, state).map(s => [s.id, s.found, s.total, s.unlocked, s.completed]),
    [['first', 4, 4, true, true], ['second', 0, 1, true, false]],
  );
  const second = play(state, 'second', ['go']);
  assert.equal(second.result.ending?.id, 'second_end');
  assert.deepEqual(second.state.quests.second, { runs: 1, secret: 0, paid: ['go'] });
  assert.deepEqual(questStatuses(demo, initial).map(s => s.unlocked), [true, false]);
});

test('магазин наград: affordable и purchase', () => {
  assert.deepEqual(affordable(demo, initial), []);
  const after = play(initial, 'first', ['kind', 'secret']).state;
  assert.equal(after.sparks, 147);
  assert.deepEqual(affordable(demo, after), ['cheap']);
  assert.deepEqual(affordable(demo, { ...after, sparks: 300 }), ['cheap', 'expensive']);

  const snapshot = structuredClone(after);
  const bought = purchase(demo, after, 'cheap');
  assert.ok(bought.ok);
  assert.equal(bought.reward.id, 'cheap');
  assert.deepEqual(bought.reward, demo.rewards[0]);
  assert.equal(bought.state.sparks, 47);
  assert.equal(bought.state.earned, after.earned);
  assert.deepEqual(bought.state, { ...after, sparks: 47 });
  assert.deepEqual(bought.state.endings, after.endings);
  assert.equal(bought.state.questId, after.questId);
  assert.equal(bought.state.sceneId, after.sceneId);
  assert.deepEqual(bought.state.daily, after.daily);
  assert.deepEqual(bought.state.achievements, after.achievements);
  // Исходное состояние не меняется.
  assert.deepEqual(after, snapshot);

  const exact = purchase(demo, { ...after, sparks: 100 }, 'cheap');
  assert.ok(exact.ok);
  assert.equal(exact.state.sparks, 0);
});

test('магазин наград: ошибки покупки', () => {
  assert.deepEqual(purchase(demo, initial, 'cheap'), { ok: false, error: 'not_enough_sparks' });
  assert.deepEqual(purchase(demo, initial, 'nope'), { ok: false, error: 'unknown_reward' });
  const after = play(initial, 'first', ['kind', 'secret']).state;
  assert.deepEqual(purchase(demo, after, 'expensive'), { ok: false, error: 'not_enough_sparks' });
  assert.deepEqual(purchase(demo, after, 'nope'), { ok: false, error: 'unknown_reward' });
});

test('достижение за первую концовку: бонус и повторная выдача', () => {
  const started = start('first');
  const middle = choose(started, 'kind');
  assert.deepEqual(middle.result.achievements, []);
  assert.deepEqual(middle.state.achievements, []);
  assert.equal(middle.state.sparks, 12);
  assert.equal(middle.state.earned, 12);

  const finish = choose(middle.state, 'secret');
  assert.equal(finish.result.achievements.length, 1);
  assert.equal(finish.result.achievements[0], demo.achievements[0]);
  assert.deepEqual(finish.result.achievements, [demo.achievements[0]]);
  assert.equal(finish.result.sparksGained, 10 + 80 + 25 + 20);
  assert.equal(finish.state.sparks, 12 + 135);
  assert.equal(finish.state.earned, 147);
  assert.deepEqual(finish.state.achievements, ['first-ending']);

  const repeat = play(finish.state, 'first', ['kind', 'secret']);
  assert.deepEqual(repeat.result.achievements, []);
  assert.deepEqual(repeat.state.achievements, ['first-ending']);
  assert.equal(repeat.result.sparksGained, 10);
  assert.equal(repeat.state.sparks, 147 + 10);
  assert.equal(repeat.state.earned, 147 + 10);
});

test('достижение за заработок: не раньше порога и при его достижении', () => {
  const first = play(initial, 'first', ['kind', 'secret']);
  assert.equal(first.state.earned, 147);
  assert.ok(!first.state.achievements.includes('rich'));
  assert.equal(holds(demo, { ...first.state, earned: 199 }, { type: 'earned', sparks: 200 }), false);
  assert.equal(holds(demo, { ...first.state, earned: 200 }, { type: 'earned', sparks: 200 }), true);

  const second = play(first.state, 'second', ['go']);
  // 10 за выбор, 30 за концовку, 25 за первую находку, 100 за полный квест и 50 за достижение:
  // 147 + 215 = 362, порог 200 пройден.
  assert.deepEqual(second.result.achievements, [demo.achievements[2]]);
  assert.equal(second.result.sparksGained, 10 + 30 + 25 + 100 + 50);
  assert.equal(second.state.sparks, 147 + 215);
  assert.equal(second.state.earned, 147 + 215);
  assert.deepEqual(second.state.achievements, ['first-ending', 'rich']);
});

test('приглашённый друг получает бонус', () => {
  const invited = send(initial, { type: 'invited' });
  assert.equal(invited.result.sparksGained, demo.sparks.invited);
  assert.equal(invited.state.sparks, demo.sparks.invited);
  assert.equal(invited.state.earned, demo.sparks.invited);
  // Счётчик приглашений у приглашённого не растёт: его считает сервер у пригласившего.
  assert.equal(invited.state.referrals, 0);
});

test('подарки: календарная серия, предел бонуса и сброс', () => {
  let state = createInitialState(content);
  const dates = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01',
    '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-06'];
  for (const [i, date] of dates.entries()) {
    const { state: next, result } = sendWith(content, state, { type: 'claimDaily', date, day: i + 1 });
    assert.deepEqual(next.daily, { lastDate: date, streak: i === 7 ? 1 : i + 1, days: i + 1 });
    assert.deepEqual(result.gift, content.daily[i]);
    // Дни 3 и 7 дают достижения за серию, день 8 — за все подарки.
    assert.equal(result.sparksGained, [20, 30, 80, 45, 60, 65, 225, 150][i]);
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
  assert.deepEqual(migrated.quests, { tower: { runs: 1, secret: 1, paid: [] } });
  assert.deepEqual(migrated.endings, ['warm']);
  assert.ok(applyEvent(content, migrated, { type: 'choose', choiceId: 'skates' }).ok);

  assert.deepEqual(migrateState(content, 'мусор'), createInitialState(content));
  const broken = migrateState(content, { ...v1, sceneId: 'нет-такой' });
  assert.equal(broken.questId, null);
  assert.equal(broken.sceneId, null);
  const current = createInitialState(content);
  assert.deepEqual(migrateState(content, current), current);
  // Оплаченные выборы переносятся, неизвестные id отбрасываются.
  const withPaid = migrateState(content, {
    ...current, quests: { tower: { runs: 0, secret: 0, paid: ['mittens', 'нет-такого'] } },
  });
  assert.deepEqual(withPaid.quests.tower, { runs: 0, secret: 0, paid: ['mittens'] });
});

test('весь набор квестов валиден, концовки уникальны', () => {
  assert.deepEqual(validateContent(content), []);
  assert.equal(content.quests.length, 20);
  const ids = content.quests.flatMap(quest => quest.endings.map(ending => ending.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const quest of content.quests) assert.equal(quest.endings.filter(ending => ending.secret).length, 1);
});
