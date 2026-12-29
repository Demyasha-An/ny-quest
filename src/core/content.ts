import { applyEvent, availableChoices } from './engine.ts';
import { createInitialState } from './state.ts';
import type { Content, GameState } from './types.ts';

export function validateContent(content: Content): string[] {
  const problems = new Set<string>();
  const ids = new Set<string>();
  function register(id: string) {
    if (!id || ids.has(id)) problems.add(`Пустой или повторный id: ${id}`);
    ids.add(id);
  }
  for (const scene of content.scenes) register(scene.id);
  if (!ids.has(content.start)) problems.add(`Неизвестный start: ${content.start}`);
  for (const ending of content.endings) register(ending.id);
  const targets = new Set(ids);
  for (const scene of content.scenes) {
    if (!scene.choices.length) problems.add(`Нет выборов: ${scene.id}`);
    for (const choice of scene.choices) {
      register(choice.id);
      if (!targets.has(choice.next)) problems.add(`Неизвестный next: ${choice.next}`);
    }
  }
  if (!content.daily.length || content.daily.some((gift, i) => gift.day !== i + 1)) {
    problems.add('Дни подарков должны идти подряд с 1');
  }
  if (problems.size) return [...problems];

  const reached = new Set<string>();
  const path = new Set<string>();
  function visit(state: GameState, steps: number) {
    const id = state.sceneId;
    if (id === null) return;
    if (path.has(id)) {
      problems.add(`Цикл сцен: ${id}`);
      return;
    }
    path.add(id);
    const choices = availableChoices(content, state);
    if (!choices.length) problems.add(`Тупик: ${id}`);
    for (const choice of choices) {
      const event = applyEvent(content, state, { type: 'choose', choiceId: choice.id });
      if (!event.ok) {
        problems.add(`Ошибка выбора ${choice.id}: ${event.error}`);
        continue;
      }
      // Check the actual order independently of the engine, which allows jumps.
      const progress = choice.secretStep === steps + 1 ? steps + 1 : steps;
      const ending = event.result.ending;
      if (!ending) {
        visit(event.state, progress);
      } else {
        reached.add(ending.id);
        if ((ending.secret || ending.id === 'secret') && steps < 3) {
          problems.add(`Концовка без полной цепочки: ${ending.id}`);
        }
      }
    }
    path.delete(id);
  }
  visit({ ...createInitialState(content), sceneId: content.start }, 0);
  for (const ending of content.endings) {
    if (!reached.has(ending.id)) problems.add(`Недостижимая концовка: ${ending.id}`);
  }
  return [...problems];
}
