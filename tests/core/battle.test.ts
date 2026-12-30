import assert from 'node:assert/strict';
import test from 'node:test';
import {
  affordable, applyEvent, availableMoves, createInitialState, foeMove, judge, migrateState, purchase,
} from '../../src/core/index.ts';
import type { DuelState, GameEvent, GameState, Move } from '../../src/core/index.ts';
import { demo } from './fixture.ts';

const rules = demo.battles.rules;
const DATE = '2027-01-01';

/** Искры есть, заработок с нуля: достижение «Богач» уже получено, чтобы не мешать счёту. */
function base(sparks = 1000): GameState {
  return { ...createInitialState(demo), sparks, earned: 0, achievements: ['rich'] };
}

function send(state: GameState, event: GameEvent) {
  const response = applyEvent(demo, state, event);
  assert.ok(response.ok, JSON.stringify(response));
  return response;
}

function fail(state: GameState, event: GameEvent, code: string) {
  assert.deepEqual(applyEvent(demo, state, event), { ok: false, error: code });
}

const duel = (state: GameState, heroId: string, date = DATE, mode: 'duel' | 'cup' = 'duel') =>
  send(state, { type: 'duel', heroId, mode, date });

/** Сыграть ходы в текущем поединке, пока он не закончится. */
function rounds(state: GameState, moves: readonly Move[]) {
  let response = send(state, { type: 'round', move: moves[0]! });
  for (const move of moves.slice(1)) {
    if (response.result.battle?.finished) break;
    response = send(response.state, { type: 'round', move });
  }
  return response;
}

/** Победа над первым героем: он ходит теплом, временем и смекалкой по кругу. */
const beatFirst = (state: GameState, date = DATE, mode: 'duel' | 'cup' = 'duel') =>
  rounds(duel(state, 'first-hero', date, mode).state, ['time', 'wit', 'warmth']);

/** Второй герой всегда ходит временем. */
const beatSecond = (state: GameState, date = DATE, mode: 'duel' | 'cup' = 'duel') =>
  rounds(duel(state, 'second-hero', date, mode).state, ['wit', 'wit', 'wit']);

/** Поражение от первого героя. */
const loseToFirst = (state: GameState, date = DATE, mode: 'duel' | 'cup' = 'duel') =>
  rounds(duel(state, 'first-hero', date, mode).state, ['wit', 'warmth', 'time']);

test('таблица ходов: тепло — смекалку, смекалка — время, время — тепло', () => {
  assert.equal(judge('warmth', 'wit'), 'win');
  assert.equal(judge('wit', 'time'), 'win');
  assert.equal(judge('time', 'warmth'), 'win');
  assert.equal(judge('wit', 'warmth'), 'lose');
  assert.equal(judge('time', 'wit'), 'lose');
  assert.equal(judge('warmth', 'time'), 'lose');
  for (const move of ['warmth', 'time', 'wit'] as const) assert.equal(judge(move, move), 'tie');
});

test('почерк героя: только базовые ходы по кругу, без signature, иначе style', () => {
  const first = demo.battles.heroes[0]!;
  const start = duel(base(), first.id).state.battle.duel!;
  const at = (round: number): DuelState => ({ ...start, round });
  assert.deepEqual([0, 1, 2, 3].map(i => foeMove(first, at(i))), ['warmth', 'time', 'wit', 'warmth']);
  assert.equal(foeMove(demo.battles.heroes[2]!, at(2)), 'wit');
  assert.deepEqual(availableMoves(at(2)), ['warmth', 'time', 'wit']);
});

test('начало поединка без искр, заработок не тронут, ошибки', () => {
  const started = duel(base(0), 'first-hero');
  assert.equal(started.state.sparks, 0);
  assert.equal(started.state.earned, 0);
  assert.equal(started.result.battle, null);
  assert.deepEqual(started.state.battle.duel, {
    mode: 'duel', heroId: 'first-hero', stage: 0, round: 0,
    wins: 0, losses: 0, log: [], entry: 0,
  });
  assert.equal(started.state.battle.day, DATE);
  assert.equal(started.state.battle.today, 1);

  fail(started.state, { type: 'duel', heroId: 'second-hero', mode: 'duel', date: DATE }, 'battle_busy');
  fail(base(), { type: 'duel', heroId: 'nope', mode: 'duel', date: DATE }, 'unknown_hero');
  fail(base(), { type: 'duel', heroId: 'first-hero', mode: 'duel', date: '2027-02-30' }, 'bad_date');
  fail(base(), { type: 'duel', heroId: 'first-hero', mode: 'cup', date: DATE }, 'hero_locked');
  fail(base(), { type: 'round', move: 'warmth' }, 'no_duel');
  // Дата назад не принимается: сутки нельзя продлить.
  const yesterday = { ...base(), battle: { ...base().battle, day: '2026-12-31', today: 1 } };
  fail(yesterday, { type: 'duel', heroId: 'first-hero', mode: 'duel', date: '2026-12-30' }, 'bad_date');
});

test('досрочная победа 2:0, лог и доступные ходы', () => {
  const started = duel(base(), 'first-hero');
  fail(started.state, { type: 'round', move: 'signature' }, 'bad_move');
  assert.deepEqual(availableMoves(started.state.battle.duel!), ['warmth', 'time', 'wit']);

  const first = send(started.state, { type: 'round', move: 'time' });
  assert.deepEqual(first.result.battle, {
    heroId: 'first-hero', mode: 'duel', stage: 0,
    round: { round: 1, mine: 'time', theirs: 'warmth', outcome: 'win', mineWins: 1, theirsWins: 0 },
    finished: false, outcome: null, nextStage: false, cup: false,
  });
  assert.equal(first.state.battle.duel?.wins, 1);
  assert.equal(first.state.battle.duel?.losses, 0);
  assert.equal(first.state.battle.duel?.log.length, 1);

  const second = send(first.state, { type: 'round', move: 'wit' });
  assert.equal(second.result.battle?.round.mineWins, 2);
  assert.equal(second.result.battle?.round.theirsWins, 0);
  assert.equal(second.result.battle?.finished, true);
  assert.equal(second.result.battle?.outcome, 'win');
  assert.equal(second.state.battle.duel, null);
});

test('победа 2:1 в третьем раунде', () => {
  const third = rounds(duel(base(), 'first-hero').state, ['time', 'warmth', 'warmth']);
  assert.equal(third.result.battle?.round.round, 3);
  assert.equal(third.result.battle?.round.mineWins, 2);
  assert.equal(third.result.battle?.round.theirsWins, 1);
  assert.equal(third.result.battle?.outcome, 'win');
  assert.equal(third.state.battle.duel, null);
});

test('победа: искры, серия, трофей и достижения', () => {
  const won = beatFirst(base());
  assert.equal(won.result.battle?.outcome, 'win');
  assert.equal(won.result.battle?.cup, false);
  assert.equal(won.state.battle.wins, 1);
  assert.equal(won.state.battle.streak, 1);
  assert.equal(won.state.battle.best, 1);
  assert.deepEqual(won.state.battle.heroes, ['first-hero']);
  assert.equal(won.result.sparksGained, 15 + 50 + 100);
  assert.equal(won.state.sparks, 1165);
  assert.equal(won.state.earned, 165);
  assert.deepEqual(won.result.achievements.map(item => item.id), ['duelist', 'hero-first']);

  // Повторная победа над тем же героем трофей и достижение не повторяет.
  const again = beatFirst(won.state, '2027-01-02');
  assert.equal(again.result.sparksGained, rules.win);
  assert.deepEqual(again.result.achievements, []);
  assert.equal(again.state.battle.streak, 2);
  assert.deepEqual(again.state.battle.heroes, ['first-hero']);
});

test('поражение и ничья: серия, возврат входа', () => {
  const lost = loseToFirst(base());
  assert.equal(lost.result.battle?.outcome, 'lose');
  assert.equal(lost.state.battle.losses, 1);
  assert.equal(lost.state.battle.streak, 0);
  assert.equal(lost.state.sparks, 1000 - rules.entry);
  assert.equal(lost.state.battle.duel, null);

  assert.equal(lost.result.battle?.round.round, 2);
  const withStreak = { ...lost.state, battle: { ...lost.state.battle, streak: 2 } };
  const tied = rounds(duel(withStreak, 'first-hero', '2027-01-02').state, ['time', 'warmth', 'wit']);
  assert.equal(tied.result.battle?.outcome, 'tie');
  assert.equal(tied.result.battle?.round.round, 3);
  assert.equal(tied.result.battle?.round.mineWins, 1);
  assert.equal(tied.result.battle?.round.theirsWins, 1);
  assert.equal(tied.state.battle.draws, 1);
  assert.equal(tied.state.battle.streak, 2);
  assert.equal(tied.state.sparks, lost.state.sparks);
});

test('лимит поединков в сутки и сброс на новую дату', () => {
  let state = base();
  for (let i = 1; i <= 5; i++) {
    state = duel(state, 'first-hero').state;
    assert.equal(state.battle.today, i);
    state = rounds(state, ['time', 'wit']).state;
  }
  fail(state, { type: 'duel', heroId: 'first-hero', mode: 'duel', date: DATE }, 'daily_limit');
  const next = duel(state, 'first-hero', '2027-01-02');
  assert.equal(next.state.battle.today, 1);
  assert.equal(next.state.battle.day, '2027-01-02');
});

test('кубок: этапы, победа и поражение', () => {
  const two = beatSecond(beatFirst(base()).state).state;
  const heroes = rounds(duel(two, 'third-hero').state, ['warmth', 'warmth']).state;
  assert.deepEqual(heroes.battle.heroes, demo.battles.cup);
  fail(heroes, { type: 'duel', heroId: 'second-hero', mode: 'cup', date: '2027-01-03' }, 'hero_locked');

  const stage1 = beatFirst(heroes, '2027-01-03', 'cup');
  assert.equal(stage1.state.sparks, heroes.sparks - rules.cupEntry + rules.win);
  assert.equal(stage1.result.battle?.nextStage, true);
  assert.equal(stage1.result.battle?.cup, false);
  assert.equal(stage1.state.battle.duel?.heroId, 'second-hero');
  assert.equal(stage1.state.battle.duel?.stage, 1);
  assert.equal(stage1.state.battle.duel?.entry, 0);

  const stage2 = rounds(stage1.state, ['wit', 'wit', 'wit']);
  assert.equal(stage2.result.battle?.nextStage, true);
  assert.equal(stage2.state.battle.duel?.heroId, 'third-hero');
  assert.equal(stage2.state.battle.duel?.entry, 0);
  const stage3 = rounds(stage2.state, ['warmth', 'warmth']);
  assert.equal(stage3.result.battle?.cup, true);
  assert.equal(stage3.state.battle.cup, true);
  assert.equal(stage3.state.battle.duel, null);
  assert.equal(stage3.state.battle.today, 1);

  // Поражение на этапе закрывает попытку, кубок можно начать заново.
  const lost = loseToFirst(stage3.state, '2027-01-04', 'cup');
  assert.equal(lost.result.battle?.outcome, 'lose');
  assert.equal(lost.state.battle.duel, null);
  assert.equal(lost.state.battle.cup, true);
});

test('награда с условием: закрыта до победы и открывается после', () => {
  const before = base();
  assert.deepEqual(affordable(demo, before), ['cheap', 'expensive']);
  assert.deepEqual(purchase(demo, before, 'trophy'), { ok: false, error: 'reward_locked' });

  const won = beatFirst(before).state;
  assert.ok(affordable(demo, won).includes('trophy'));
  const bought = purchase(demo, won, 'trophy');
  assert.ok(bought.ok);
  assert.equal(bought.reward.id, 'trophy');
  assert.equal(bought.state.sparks, won.sparks);
});

test('перенос состояния: прогресс битв и поединок сохраняются, чужое отбрасывается', () => {
  const duelState = rounds(duel(base(), 'first-hero').state, ['time']).state.battle.duel!;
  const migrated = migrateState(demo, {
    ...createInitialState(demo),
    battle: {
      wins: 2, losses: 1, draws: 0, streak: 1, best: 2, heroes: ['first-hero', 'нет-такого'],
      day: '2027-01-01', today: 1, cup: true, duel: duelState,
    },
  });
  assert.equal(migrated.battle.wins, 2);
  assert.equal(migrated.battle.best, 2);
  assert.equal(migrated.battle.cup, true);
  assert.equal(migrated.battle.today, 1);
  assert.deepEqual(migrated.battle.heroes, ['first-hero']);
  assert.deepEqual(migrated.battle.duel, duelState);
  assert.equal(rounds(migrated, ['wit']).result.battle?.outcome, 'win');
  const old = { heroId: 'first-hero', mode: 'duel', round: 1, hearts: 3, theirs: 2 };
  assert.equal(migrateState(demo, { ...migrated, battle: { ...migrated.battle, duel: old } }).battle.duel, null);

  // Поединок с неизвестным героем и мусор в логе не переносятся.
  const broken = migrateState(demo, {
    ...createInitialState(demo),
    battle: { ...createInitialState(demo).battle, duel: { ...duelState, heroId: 'нет-такого' } },
  });
  assert.equal(broken.battle.duel, null);
  const noisy = migrateState(demo, {
    ...createInitialState(demo),
    battle: { ...createInitialState(demo).battle, duel: { ...duelState, log: [{ round: 1, mine: 'прыжок' }] } },
  });
  assert.deepEqual(noisy.battle.duel?.log, []);
  assert.deepEqual(migrateState(demo, 'мусор').battle, createInitialState(demo).battle);
});

test('неизвестный ход отклоняется', () => {
  const started = duel(base(), 'first-hero');
  fail(started.state, { type: 'round', move: 'jump' as unknown as Move }, 'bad_move');
});
