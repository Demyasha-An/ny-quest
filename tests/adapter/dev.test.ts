import test from 'node:test';
import assert from 'node:assert/strict';
import { createDevAdapter } from '../../src/adapter/dev.ts';
import { loadContent } from '../../server/content.ts';
import { targetsFor } from '../../src/core/targets.ts';

test('local adapter owns state, clock and round seed; provides ranking, prizes and reset', async () => {
  const content = loadContent();
  content.tapper.goal = 1;
  let now = Date.parse('2027-01-01T10:00:00Z');
  const adapter = createDevAdapter({ content, clock: () => now });
  const input = { date: '', now: 0 };
  await adapter.send({ type: 'tap', ...input });
  assert.equal((await adapter.bootstrap()).pendingPoints, 0);
  assert.equal((await adapter.bootstrap()).pendingDays, 3);
  const { state } = await adapter.send({ type: 'roundStart', seed: -1, ...input });
  const seed = state.game.round!.seed;
  assert.ok(seed > 0);
  assert.equal(state.game.round!.catches, 0);
  state.game.round!.catches = 2;
  now += content.game.duration * 1000;
  await adapter.send({ type: 'roundFinish', seed, ...input });
  assert.equal((await adapter.leaderboard()).me?.catches, 0);
  assert.deepEqual((await adapter.prizes()).list, content.prizes);
  assert.equal((await adapter.subscription()).status, 'disabled');
  await assert.rejects(adapter.send({ type: 'referral', now }), /unknown_event/);
  assert.equal((await adapter.reset!()).pendingPoints, 0);
  assert.equal((await adapter.leaderboard()).total, 0);
});

test('local throws use chimney opening time at landing and report the chimney ID', async () => {
  const content = loadContent();
  const { duration, flightMs } = content.game;
  const start = Date.parse('2027-01-01T10:00:00Z');
  let now = start;
  const adapter = createDevAdapter({ content, clock: () => now });
  const input = { date: '', now: 0 };
  const { state } = await adapter.send({ type: 'roundStart', seed: -1, ...input });
  const seed = state.game.round!.seed;
  for (const open of [false, true]) {
    let time = (now - start) / 1000;
    while (time < duration && (!targetsFor(seed, time, duration)[0]!.open ||
      targetsFor(seed, time + flightMs / 1000, duration)[0]!.open !== open)) time += 0.1;
    assert.ok(time + flightMs / 1000 < duration);
    now = start + Math.round(time * 1000);
    const target = targetsFor(seed, time + flightMs / 1000, duration)[0]!;
    // Aim left of centre so a neighbouring open chimney cannot catch a missed gift.
    const shot = await adapter.send({ ...input, type: 'throw', seed, time, x: target.x - 0.02, y: target.y });
    assert.equal(shot.result.game?.chimneyId, open ? 0 : null);
    assert.equal(shot.state.game.round?.catches, Number(open));
    now += content.game.cooldownMs;
  }
});
