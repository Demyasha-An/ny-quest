import assert from 'node:assert/strict';
import test from 'node:test';
import { validateContent } from '../../src/core/index.ts';
import type { Content } from '../../src/core/index.ts';
import { content, demo } from './fixture.ts';

test('набор квестов валиден и тексты укладываются в рекомендованные лимиты', () => {
  assert.deepEqual(validateContent(content), []);
  for (const quest of content.quests) {
    assert.ok(quest.description.length <= 200);
    for (const scene of quest.scenes) {
      assert.ok(scene.text.length <= 350, `${quest.id}/${scene.id}`);
      for (const choice of scene.choices) {
        assert.ok(choice.label.length <= 60, `${quest.id}/${choice.id}`);
        assert.ok(choice.sparks >= 10 && choice.sparks <= 15);
      }
    }
    for (const ending of quest.endings) assert.ok(ending.text.length <= 300, `${quest.id}/${ending.id}`);
  }
  assert.deepEqual(content.daily.filter(gift => gift.hint).map(gift => gift.day), [2, 4, 6]);
});

test('демо-контент валиден', () => {
  assert.deepEqual(validateContent(demo), []);
});

const invalid: Record<string, [Content, (c: Content) => void]> = {
  'дубль id сцены': [demo, c => { c.quests[0]!.scenes[1]!.id = 'one'; }],
  'неизвестный next': [demo, c => { c.quests[0]!.scenes[0]!.choices[0]!.next = 'missing'; }],
  'нет start': [demo, c => { c.quests[0]!.start = 'missing'; }],
  'сцена с одним выбором': [demo, c => { c.quests[1]!.scenes[0]!.choices = [c.quests[1]!.scenes[0]!.choices[0]!]; }],
  'дни подарков не подряд': [demo, c => { c.daily.splice(0, 1); }],
  'тупик': [demo, c => {
    for (const choice of c.quests[0]!.scenes[1]!.choices) if (!choice.secretStep) choice.requires = { wit: 99 };
  }],
  'недостижимая концовка': [demo, c => {
    c.quests[0]!.scenes[1]!.choices.find(choice => choice.next === 'first_good')!.requires = { wit: 99 };
  }],
  'секретная концовка без цепочки': [demo, c => {
    delete c.quests[0]!.scenes[1]!.choices.find(choice => choice.next === 'first_secret')!.requires;
  }],
  'повтор id концовки между квестами': [demo, c => { c.quests[1]!.endings[0]!.id = 'first_good'; }],
  'длинный текст': [demo, c => { c.quests[0]!.scenes[0]!.text = 'а'.repeat(401); }],
  'плохой id': [demo, c => { c.quests[0]!.scenes[0]!.id = 'One'; }],
  'неизвестный показатель': [demo, c => {
    (c.quests[0]!.scenes[0]!.choices[0]!.effects as Record<string, number>).luck = 2;
  }],
  'нулевая цена награды': [demo, c => { c.rewards[0]!.price = 0; }],
  'повторный id награды': [demo, c => { c.rewards[1]!.id = c.rewards[0]!.id; }],
  'награда без лимита': [demo, c => { delete (c.rewards[0] as { limit?: number }).limit; }],
  'две награды на 90 дней': [demo, c => {
    c.rewards[1]!.benefit = { type: 'days', value: 90 };
    c.rewards[2]!.benefit = { type: 'days', value: 90 };
  }],
  'больше 12 наград': [demo, c => {
    for (let i = c.rewards.length; i < 13; i++) c.rewards.push({ ...c.rewards[0]!, id: `reward-${i}` });
  }],
  'неизвестный when.type': [demo, c => {
    (c.achievements[0]!.when as unknown as { type: string }).type = 'unknown';
  }],
  'questEndings на несуществующий квест': [demo, c => {
    const when = c.achievements[1]!.when;
    if (when.type === 'questEndings') when.quest = 'missing';
  }],
  'пропуск звена цепочки': [content, c => {
    delete c.quests[0]!.scenes[1]!.choices.find(choice => choice.secretStep === 2)!.requires;
  }],
  'секретная концовка не требует всю цепочку': [content, c => {
    c.quests[0]!.scenes[4]!.choices.find(choice => choice.next === 'secret')!.requires = { secret: 1 };
  }],
};

for (const [name, [base, change]] of Object.entries(invalid)) {
  test(`ошибка контента: ${name}`, () => {
    const copy = structuredClone(base);
    change(copy);
    assert.ok(validateContent(copy).length > 0, name);
  });
}
