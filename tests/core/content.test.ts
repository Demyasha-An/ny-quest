import assert from 'node:assert/strict';
import test from 'node:test';
import { validateContent } from '../../src/core/index.ts';
import type { Content } from '../../src/core/index.ts';
import { content } from './fixture.ts';

test('квест валиден и тексты укладываются в лимиты', () => {
  assert.deepEqual(validateContent(content), []);
  for (const scene of content.scenes) {
    assert.ok(scene.text.length <= 350);
    for (const c of scene.choices) {
      assert.ok(c.label.length <= 60);
      assert.ok(c.sparks >= 10 && c.sparks <= 15);
    }
  }
  for (const ending of content.endings) assert.ok(ending.text.length <= 300);
  assert.deepEqual(content.daily.filter(g => g.hint).map(g => g.day), [2, 4, 6]);
});

const invalid: Record<string, (c: Content) => void> = {
  'дубль id': c => { c.scenes[0]!.choices[0]!.id = c.start; },
  'неизвестный next': c => { c.scenes[0]!.choices[0]!.next = 'missing'; },
  'нет start': c => { c.start = 'missing'; },
  'сцена без выборов': c => { c.scenes[0]!.choices = []; },
  'дни подарков не подряд': c => { c.daily.splice(2, 1); },
  'тупик': c => { for (const choice of c.scenes[4]!.choices) choice.requires = { wit: 99 }; },
  'недостижимая концовка': c => { c.scenes[4]!.choices[0]!.requires = { time: 99 }; },
  'пропуск звена цепочки': c => { delete c.scenes[3]!.choices[1]!.requires; },
};

for (const [name, change] of Object.entries(invalid)) {
  test(`ошибка контента: ${name}`, () => {
    const copy = structuredClone(content);
    change(copy);
    assert.ok(validateContent(copy).length > 0);
  });
}
