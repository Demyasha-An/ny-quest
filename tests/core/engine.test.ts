import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyEvent, availableChoices, createInitialState, currentScene, rewardEligibility,
} from '../../src/core/index.ts';
import type { GameEvent, GameState } from '../../src/core/index.ts';
import { content } from './fixture.ts';

const initial = createInitialState(content);

function send(state: GameState, event: GameEvent) {
  const before = structuredClone(state);
  const response = applyEvent(content, state, event);
  assert.deepEqual(state, before);
  assert.ok(response.ok);
  assert.notEqual(response.state, state);
  return response;
}

function error(state: GameState, event: GameEvent, code: string) {
  assert.deepEqual(applyEvent(content, state, event), { ok: false, error: code });
}

function start(state = initial) {
  return send(state, { type: 'start' }).state;
}

function choose(state: GameState, choiceId: string) {
  return send(state, { type: 'choose', choiceId });
}

test('начало, выбор, переход, перезапуск и ошибки', () => {
  assert.equal(currentScene(content, initial), null);
  assert.deepEqual(availableChoices(content, initial), []);
  error(initial, { type: 'choose', choiceId: 'alley' }, 'not_in_scene');
  error(initial, { type: 'missing' } as unknown as GameEvent, 'unknown_event');
  const market = start();
  assert.equal(currentScene(content, market)?.id, 'market');
  error(market, { type: 'choose', choiceId: 'tea' }, 'unknown_choice');
  const home = choose(market, 'alley');
  assert.equal(home.state.sceneId, 'home');
  assert.deepEqual(home.state.stats, { warmth: 0, time: 2, wit: 0 });
  assert.equal(home.result.sparksGained, 10);
  assert.equal(home.state.sparks, 10);
  assert.equal(home.result.finished, false);
  error(home.state, { type: 'choose', choiceId: 'tea' }, 'choice_locked');
  const mittens = choose(market, 'mittens');
  assert.ok(mittens.result.secretAdvanced);
  assert.deepEqual(start(mittens.state), { ...market, sparks: 12 });
});

function express(state: GameState) {
  const midnight = ['mittens', 'tea', 'lanterns', 'glasses'].reduce(
    (s, id) => choose(s, id).state, start(state),
  );
  return choose(midnight, 'bell');
}

test('золотой маршрут: Полуночный экспресс', () => {
  const { state, result } = express(initial);
  assert.deepEqual(state, {
    contentVersion: 1, sceneId: null, stats: { warmth: 6, time: 0, wit: 2 },
    sparks: 171, endings: ['secret'], secret: 3, runs: 1, lastEndingId: 'secret',
    daily: { lastDate: null, streak: 0, days: 0 }, referrals: 0,
  });
  assert.equal(result.ending?.id, 'secret');
  assert.ok(result.finished && result.newEnding);
  assert.equal(result.sparksGained, 120);
});

test('повтор без бонуса за открытие, сохранение подарка и приглашения', () => {
  const referral = send(initial, { type: 'referral' });
  assert.equal(referral.state.referrals, 1);
  assert.equal(referral.result.sparksGained, 30);
  const gift = send(referral.state, { type: 'claimDaily', day: 1, date: '2026-12-30' });
  const first = express(gift.state);
  const second = express(first.state);
  assert.equal(second.state.runs, 2);
  assert.equal(second.state.referrals, 1);
  assert.deepEqual(second.state.daily, gift.state.daily);
  assert.deepEqual(second.state.endings, ['secret']);
  assert.equal(second.result.newEnding, false);
  assert.equal(second.result.sparksGained, 95);
  assert.equal(second.state.sparks, 50 + 171 + 146);
});

test('все доступные пути без тупиков, секрет только по цепочке', t => {
  const endings = new Set<string>();
  let routes = 0;
  let finals = 0;
  function walk(state: GameState, steps: number[], depth: number) {
    assert.equal(state.sceneId, ['market', 'home', 'crossing', 'tower', 'midnight'][depth]);
    const choices = availableChoices(content, state);
    assert.ok(choices.length > 0);
    if (depth === 4) routes++;
    for (const choice of choices) {
      const { state: next, result } = choose(state, choice.id);
      const path = choice.secretStep ? [...steps, choice.secretStep] : steps;
      assert.equal(next.secret, path.length);
      if (depth < 4) {
        walk(next, path, depth + 1);
      } else {
        assert.ok(result.finished && result.ending);
        if (result.ending.id === 'secret') assert.deepEqual(path, [1, 2, 3]);
        endings.add(result.ending.id);
        finals++;
      }
    }
  }
  walk(start(), [], 0);
  t.diagnostic(`${routes} маршрутов до полуночи, ${finals} с выбором финала`);
  assert.equal(routes, 45);
  assert.deepEqual(endings, new Set(['perfect', 'warm', 'rush', 'surprise', 'secret']));
});

test('без особых поступков нет ни прогресса, ни секретного финала', () => {
  function walk(state: GameState) {
    assert.equal(state.secret, 0);
    for (const choice of availableChoices(content, state)) {
      if (choice.secretStep) continue;
      const { state: next, result } = choose(state, choice.id);
      assert.equal(result.secretAdvanced, false);
      assert.notEqual(result.ending?.id, 'secret');
      walk(next);
    }
  }
  walk(start());
});

test('награды за первую и за все пять находок', () => {
  assert.deepEqual(rewardEligibility(content, initial), { basic: false, secret: false });
  let state = initial;
  const routes = [
    ['mittens', 'tea', 'race', 'glasses', 'bell'],
    ['mittens', 'tea', 'race', 'marks', 'sing'],
    ['alley', 'skates', 'race', 'marks', 'countdown'],
    ['alley', 'skates', 'race', 'marks', 'pop'],
    ['mittens', 'skates', 'lanterns', 'marks', 'chimes'],
  ];
  for (const [i, route] of routes.entries()) {
    state = route.reduce((s, id) => choose(s, id).state, start(state));
    assert.deepEqual(rewardEligibility(content, state), { basic: true, secret: i === 4 });
  }
  assert.deepEqual(state.endings, ['secret', 'warm', 'rush', 'surprise', 'perfect']);
});

test('подарки: календарная серия, предел бонуса и сброс', () => {
  let state = initial;
  const dates = ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01',
    '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-06'];
  for (const [i, date] of dates.entries()) {
    const { state: next, result } = send(state, { type: 'claimDaily', date, day: i + 1 });
    assert.deepEqual(next.daily, { lastDate: date, streak: i === 7 ? 1 : i + 1, days: i + 1 });
    assert.deepEqual(result.gift, content.daily[i]);
    assert.equal(result.sparksGained, [20, 30, 40, 45, 60, 65, 75, 50][i]);
    assert.equal(next.sparks, state.sparks + result.sparksGained);
    state = next;
  }
});

test('подарки: повторы, прошлые и некорректные даты, неверный день', () => {
  const event = { type: 'claimDaily', date: '2028-02-29', day: 1 } as const;
  const { state } = send(initial, event);
  error(state, event, 'already_claimed');
  error(state, { ...event, date: '2028-02-28' }, 'already_claimed');
  for (const date of ['2027-02-29', '2026-13-01', '2027-1-01', '2026-12-31T00:00Z']) {
    error(initial, { ...event, date }, 'bad_date');
  }
  for (const day of [0, 9, 1.5]) error(initial, { ...event, day }, 'bad_day');
});
