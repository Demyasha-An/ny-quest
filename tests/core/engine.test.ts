import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyEvent, createInitialState, HOUSES, ROUND_MAX_MS, TAP_INTERVAL_MS, targetsFor, THROW_DRIFT_MS,
} from '../../src/core/index.ts';
import type { GameEvent, GameState } from '../../src/core/index.ts';
import { content, openChimneyAt } from './fixture.ts';

const DAY = 86_400_000;
const { game, tapper } = content;
const targetsAt = (seed: number, time: number) => targetsFor(seed, time, game.duration);
const start = (): GameState => createInitialState(content);

function send(state: GameState, event: GameEvent) {
  const applied = applyEvent(content, state, event);
  assert.ok(applied.ok, applied.ok ? '' : applied.error);
  return applied;
}

function fail(state: GameState, event: GameEvent, error: string) {
  const applied = applyEvent(content, state, event);
  assert.equal(applied.ok, false);
  assert.equal(applied.ok ? '' : applied.error, error);
}

function tapToGoal(state: GameState, date: string, from: number) {
  let current = state;
  let now = from;
  for (;;) {
    const applied = applyEvent(content, current, { type: 'tap', date, now });
    if (!applied.ok) {
      assert.equal(applied.error, 'already_claimed');
      return { state: current, now };
    }
    current = applied.state;
    if (applied.result.tapperDone) return { state: current, now, gained: applied.result.pointsGained };
    now += TAP_INTERVAL_MS;
  }
}

function begin(state: GameState, date: string, now: number, seed = 7) {
  return send(state, { type: 'roundStart', date, now, seed }).state;
}

/** Бросок в открытый дымоход; если открытых нет, ждёт следующего интервала. */
function throwAtOpenChimney(state: GameState, now: number, seed = 7) {
  const round = state.game.round!;
  for (let attempt = 0; attempt < 40; attempt++, now += game.cooldownMs) {
    const time = (now - round.started) / 1000;
    const chimney = openChimneyAt(seed, time);
    if (chimney) return send(state, { type: 'throw', date: round.date, now, seed, time, x: chimney.x, y: chimney.y });
  }
  assert.fail('должен быть открытый дымоход');
}

test('тапалка: цель приносит баллы один раз, дальше до завтра нажатия не засчитываются', () => {
  const { state, now, gained } = tapToGoal(start(), '2027-01-02', 1_000);
  assert.equal(state.tapper.count, tapper.goal);
  assert.equal(state.tapper.doneDate, '2027-01-02');
  assert.equal(gained, tapper.points);
  assert.equal(state.points, tapper.points);
  fail(state, { type: 'tap', date: '2027-01-02', now: now + TAP_INTERVAL_MS }, 'already_claimed');
  assert.equal(state.points, tapper.points);
});

test('тапалка: незавершённый цикл переносится, завершённый начинается заново', () => {
  let state = start();
  for (let i = 1; i <= 400; i++) state = send(state, { type: 'tap', date: '2027-01-02', now: i * 100 }).state;
  assert.equal(state.tapper.count, 400);
  const next = send(state, { type: 'tap', date: '2027-01-03', now: 400 * 100 + DAY });
  assert.equal(next.state.tapper.count, 401);
  assert.equal(next.state.points, 0);
  const done = tapToGoal(next.state, '2027-01-03', 400 * 100 + DAY + 1000);
  assert.equal(done.state.points, tapper.points);
  const fresh = send(done.state, { type: 'tap', date: '2027-01-04', now: done.now + DAY });
  assert.equal(fresh.state.tapper.count, 1);
  assert.equal(fresh.state.points, tapper.points);
});

test('тапалка: интервал между нажатиями и дата не подделываются', () => {
  const first = send(start(), { type: 'tap', date: '2027-01-02', now: 10_000 });
  fail(first.state, { type: 'tap', date: '2027-01-02', now: 10_000 + TAP_INTERVAL_MS - 1 }, 'rate_limited');
  fail(first.state, { type: 'tap', date: '2027-01-01', now: 20_000 }, 'bad_date');
  fail(first.state, { type: 'tap', date: '2027-02-30', now: 20_000 }, 'bad_date');
  fail(first.state, { type: 'tap', date: '2027-01-02', now: 1.5 }, 'bad_date');
  assert.equal(send(first.state, { type: 'tap', date: '2027-01-02', now: 10_000 + TAP_INTERVAL_MS }).state.tapper.count, 2);
});

test('игра: дым блокирует бросок даже если к приземлению печь потухнет', () => {
  const state = begin(start(), '2027-01-02', 1_000);
  const { x, y, open } = targetsAt(7, 1)[7]!;
  assert.equal(open, false);
  assert.equal(targetsAt(7, 1 + game.flightMs / 1000)[7]!.open, true);
  fail(state, { type: 'throw', date: '2027-01-02', now: 2_000, seed: 7, time: 1, x, y }, 'CHIMNEY_HOT');
  assert.equal(state.game.round!.gifts, game.gifts);
  assert.equal(state.game.round!.lastThrow, 0);
});

test('игра: попадание без дыма даёт очко, при появлении дыма в полёте подарок сгорает', () => {
  const state = begin(start(), '2027-01-02', 1_000);
  const first = throwAtOpenChimney(state, 2_000);
  assert.equal(first.result.game!.hit, true);
  assert.equal(first.result.game!.catches, 1);
  assert.equal(first.result.game!.giftsLeft, game.gifts - 1);
  assert.ok(first.result.game!.chimneyId !== null && first.result.game!.chimneyId < HOUSES);
  assert.equal(first.state.game.round!.catches, 1);
  const time = 2;
  const { x, y, open } = targetsAt(7, time)[4]!;
  assert.equal(open, true);
  assert.equal(targetsAt(7, time + game.flightMs / 1000)[4]!.open, false);
  const miss = send(first.state, { type: 'throw', date: '2027-01-02', now: 3_000, seed: 7, time, x, y });
  assert.equal(miss.result.game!.hit, false);
  assert.equal(miss.result.game!.chimneyId, null);
  assert.equal(miss.result.game!.catches, 1);
  assert.equal(miss.result.game!.giftsLeft, game.gifts - 2);
  // Один и тот же открытый дымоход принимает несколько подарков.
  const again = throwAtOpenChimney(miss.state, 3_000 + 2 * game.cooldownMs);
  assert.equal(again.result.game!.catches, 2);
});

test('игра: дымоходы открываются и закрываются по расписанию, зависящему от seed', () => {
  const open = (seed: number, time: number) => targetsAt(seed, time).filter(target => target.open).length;
  let changes = 0;
  let previous = open(7, 0);
  for (let time = 0.5; time < game.duration; time += 0.5) {
    const current = open(7, time);
    if (current !== previous) changes += 1;
    previous = current;
  }
  assert.ok(changes >= 10, `расписание должно меняться, изменений: ${changes}`);
  assert.notDeepEqual(targetsAt(7, 1).map(target => target.open), targetsAt(8, 1).map(target => target.open));
  assert.equal(targetsAt(7, game.duration).filter(target => target.open).length, 0);
});

test('игра: три попытки в сутки, при равном счёте лучший результат остаётся ранним', () => {
  let state = start();
  const date = '2027-01-02';
  const play = (now: number, throws: number) => {
    state = begin(state, date, now);
    for (let i = 0; i < throws; i++) state = throwAtOpenChimney(state, now + 1_000 + i * game.cooldownMs).state;
    const finished = send(state, { type: 'roundFinish', date, now: now + game.duration * 1000, seed: 7 });
    state = finished.state;
    return finished.result.game!;
  };
  const first = play(1_000, 3);
  assert.equal(first.finished, true);
  assert.equal(first.newBest, true);
  assert.equal(state.game.best!.catches, 3);
  const at = state.game.best!.at;
  assert.equal(play(100_000, 3).newBest, false);
  assert.equal(state.game.best!.at, at);
  assert.equal(play(200_000, 4).newBest, true);
  assert.equal(state.game.best!.catches, 4);
  assert.equal(state.game.attempts, 3);
  fail(state, { type: 'roundStart', date, now: 300_000, seed: 8 }, 'daily_limit');
  const tomorrow = send(state, { type: 'roundStart', date: '2027-01-03', now: 300_000 + DAY, seed: 8 });
  assert.equal(tomorrow.state.game.attempts, 1);
  assert.equal(tomorrow.state.game.best!.catches, 4);
});

test('игра: бросок без попытки, не вовремя, слишком часто и без подарков отклоняется', () => {
  fail(start(), { type: 'throw', date: '2027-01-02', now: 1_000, seed: 7, time: 0, x: 0.5, y: 0.5 }, 'no_round');
  const state = begin(start(), '2027-01-02', 1_000);
  const base = { date: '2027-01-02', seed: 7, x: 0.5, y: 0.5 } as const;
  fail(state, { type: 'throw', ...base, now: 2_000, time: -1 }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 2_000, time: 5 }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 2_000, time: game.duration }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 2_000, time: 0.5, x: 1.5 }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 1_000 + ROUND_MAX_MS + 1, time: 0.5 }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 2_000, time: (1_000 + THROW_DRIFT_MS + 1) / 1000 }, 'bad_throw');
  fail(state, { type: 'throw', ...base, now: 2_000, time: 0.5, seed: 8 }, 'no_round');
  const first = send(state, { type: 'throw', ...base, now: 2_000, time: 1 });
  fail(first.state, { type: 'throw', ...base, now: 2_000 + game.cooldownMs - 1, time: 1.4 }, 'rate_limited');
  const spent = { ...state.game.round!, gifts: 0 };
  fail({ ...state, game: { ...state.game, round: spent } }, { type: 'throw', ...base, now: 2_000, time: 1 }, 'no_gifts');
});

test('игра: попытка закрывается после полного времени или когда подарков нет, брошенная не возвращается', () => {
  const state = begin(start(), '2027-01-02', 1_000);
  fail(state, { type: 'roundFinish', date: '2027-01-02', now: 1_000 + game.duration * 1000 - 1, seed: 7 }, 'bad_round');
  fail(state, { type: 'roundFinish', date: '2027-01-02', now: 1_000 + game.duration * 1000, seed: 8 }, 'no_round');
  const finished = send(state, { type: 'roundFinish', date: '2027-01-02', now: 1_000 + game.duration * 1000, seed: 7 });
  assert.equal(finished.result.game!.catches, 0);
  assert.equal(finished.state.game.round, null);
  fail(finished.state, { type: 'roundFinish', date: '2027-01-02', now: 1_000 + game.duration * 1000 + 1, seed: 7 }, 'no_round');
  const spent = { ...state.game.round!, gifts: 0 };
  const early = send({ ...state, game: { ...state.game, round: spent } },
    { type: 'roundFinish', date: '2027-01-02', now: 2_000, seed: 7 });
  assert.equal(early.result.game!.finished, true);
  fail({ ...state, game: { ...state.game, round: { ...state.game.round!, gifts: 1 } } },
    { type: 'roundFinish', date: '2027-01-02', now: 2_000, seed: 7 }, 'bad_round');
  const again = begin(start(), '2027-01-02', 5_000, 3);
  const replaced = send(again, { type: 'roundStart', date: '2027-01-02', now: 6_000, seed: 4 });
  assert.equal(replaced.state.game.attempts, 2);
  assert.equal(replaced.state.game.round!.seed, 4);
});

test('рефералы начисляют баллы, состояние не меняется на месте', () => {
  const state = start();
  const invited = send(state, { type: 'invited' });
  assert.equal(invited.state.points, content.referral.invited);
  const referrer = send(state, { type: 'referral' });
  assert.equal(referrer.state.points, content.referral.inviter);
  assert.equal(referrer.state.referrals, 1);
  assert.equal(state.points, 0);
  assert.equal(state.referrals, 0);
});
