import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDevAdapter } from '../../src/adapter/dev.ts';
import { demo } from '../core/fixture.ts';

test('dev-адаптер проходит квест и выдаёт награду один раз', async () => {
  const adapter = createDevAdapter({ content: demo, today: '2027-01-01' });

  const start = await adapter.bootstrap();
  assert.equal(start.state.questId, null);
  assert.equal(start.state.sparks, 0);
  assert.deepEqual(start.rewards, { cheap: 'locked', expensive: 'locked', trophy: 'locked' });
  assert.equal(start.config.today, '2027-01-01');

  await adapter.send({ type: 'start', questId: 'first' });
  await adapter.send({ type: 'choose', choiceId: 'kind' });
  const finish = await adapter.send({ type: 'choose', choiceId: 'secret' });

  assert.equal(finish.result.finished, true);
  assert.equal(finish.result.newEnding, true);
  assert.equal(finish.result.ending?.id, 'first_secret');
  assert.equal(finish.result.unlockedQuest, 'second');
  assert.equal(finish.state.sparks, 12 + 10 + 80 + 25 + 20);
  assert.equal(finish.state.sceneId, null);
  assert.deepEqual(finish.rewards, { cheap: 'available', expensive: 'locked', trophy: 'locked' });

  const claimed = await adapter.claim('cheap');
  assert.match(claimed.code, /^DEV-CHEAP-/);
  assert.equal(claimed.state.sparks, finish.state.sparks - 100);
  assert.equal(claimed.rewards.cheap, 'claimed');
  assert.equal(claimed.rewards.expensive, 'locked');

  const after = await adapter.bootstrap();
  assert.equal(after.rewards.cheap, 'claimed');
  assert.equal(after.codes?.cheap, claimed.code);

  await assert.rejects(adapter.claim('cheap'), /already_claimed/);
  await assert.rejects(adapter.claim('expensive'), /not_enough_sparks/);
  await assert.rejects(adapter.claim('unknown'), /unknown_reward/);
});

test('dev-адаптер отклоняет неизвестный выбор, закрытый квест и повторный подарок дня', async () => {
  const adapter = createDevAdapter({ content: demo, today: '2027-01-01' });
  await assert.rejects(adapter.send({ type: 'start', questId: 'second' }), /quest_locked/);
  await adapter.send({ type: 'start', questId: 'first' });
  await assert.rejects(adapter.send({ type: 'choose', choiceId: 'нет' }), /unknown_choice/);

  const gift = await adapter.send({ type: 'claimDaily', date: '2027-01-01', day: 1 });
  assert.equal(gift.result.gift?.sparks, 20);
  assert.equal(gift.state.sparks, 20);
  await assert.rejects(adapter.send({ type: 'claimDaily', date: '2027-01-01', day: 1 }), /already_claimed/);
});

test('dev-адаптер сбрасывает прогресс', async () => {
  const adapter = createDevAdapter({ content: demo, today: '2027-01-01' });
  await adapter.send({ type: 'start', questId: 'first' });
  await adapter.send({ type: 'choose', choiceId: 'kind' });
  await adapter.send({ type: 'choose', choiceId: 'secret' });
  await adapter.claim('cheap');

  const fresh = await adapter.reset?.();
  assert.equal(fresh?.state.sparks, 0);
  assert.deepEqual(fresh?.state.endings, []);
  assert.deepEqual(fresh?.rewards, { cheap: 'locked', expensive: 'locked', trophy: 'locked' });
  assert.equal(fresh?.codes, undefined);
});
