import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDevAdapter } from '../../src/adapter/dev.ts';
import type { Content } from '../../src/core/types.ts';

const content: Content = {
  version: 1,
  title: 'Тест',
  start: 'a',
  scenes: [
    {
      id: 'a',
      title: 'A',
      text: 'A',
      choices: [{ id: 'a1', label: 'a1', effects: { warmth: 1 }, sparks: 10, next: 'b' }],
    },
    {
      id: 'b',
      title: 'B',
      text: 'B',
      choices: [
        { id: 'b1', label: 'b1', effects: {}, sparks: 10, next: 'good' },
        { id: 'b2', label: 'b2', effects: {}, sparks: 10, next: 'bad' },
      ],
    },
  ],
  endings: [
    { id: 'good', title: 'Good', text: 'Good', rank: 1, sparks: 40 },
    { id: 'bad', title: 'Bad', text: 'Bad', rank: 2, sparks: 30 },
  ],
  daily: [{ day: 1, sparks: 20 }],
  newEndingSparks: 25,
  streakBonusSparks: 5,
  maxStreakBonusSteps: 5,
  referralSparks: 30,
};

test('dev-адаптер проходит квест и выдаёт награду один раз', async () => {
  const adapter = createDevAdapter({ content, today: '2027-01-01' });

  const start = await adapter.bootstrap();
  assert.equal(start.state.sceneId, null);
  assert.equal(start.state.sparks, 0);
  assert.deepEqual(start.rewards, { basic: 'locked', secret: 'locked' });
  assert.equal(start.config.today, '2027-01-01');

  await adapter.send({ type: 'start' });
  await adapter.send({ type: 'choose', choiceId: 'a1' });
  const finish = await adapter.send({ type: 'choose', choiceId: 'b1' });

  assert.equal(finish.result.finished, true);
  assert.equal(finish.result.newEnding, true);
  assert.equal(finish.result.ending?.id, 'good');
  assert.equal(finish.state.sparks, 10 + 10 + 40 + 25);
  assert.equal(finish.state.sceneId, null);
  assert.deepEqual(finish.rewards, { basic: 'available', secret: 'locked' });

  const claimed = await adapter.claim('basic');
  assert.match(claimed.code, /^DEV-BASIC-/);

  const after = await adapter.bootstrap();
  assert.equal(after.rewards.basic, 'claimed');
  assert.equal(after.codes?.basic, claimed.code);

  await assert.rejects(adapter.claim('basic'), /already_claimed/);
  await assert.rejects(adapter.claim('secret'), /not_eligible/);
});

test('dev-адаптер отклоняет неизвестный выбор и повторный подарок дня', async () => {
  const adapter = createDevAdapter({ content, today: '2027-01-01' });
  await adapter.send({ type: 'start' });
  await assert.rejects(adapter.send({ type: 'choose', choiceId: 'нет' }), /unknown_choice/);

  const gift = await adapter.send({ type: 'claimDaily', date: '2027-01-01', day: 1 });
  assert.equal(gift.result.gift?.sparks, 20);
  assert.equal(gift.state.sparks, 20);
  await assert.rejects(adapter.send({ type: 'claimDaily', date: '2027-01-01', day: 1 }), /already_claimed/);
});
