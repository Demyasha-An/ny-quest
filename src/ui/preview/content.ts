import type { Content } from '../../core/types.ts';

export const content: Content = {
  version: 1, title: 'Спаси Новый год', start: 'market',
  newEndingSparks: 10, referralSparks: 5, streakBonusSparks: 2, maxStreakBonusSteps: 3,
  daily: [
    { day: 1, sparks: 5 },
    { day: 2, sparks: 7, hint: 'На базаре кто-то ждёт чашку горячего чая.' },
  ],
  scenes: [
    {
      id: 'market', title: 'Ёлочный базар',
      text: 'Часы на башне остановились за минуту до полуночи. У ворот мёрзнет часовщик, а на снегу блестит ключ.',
      choices: [
        { id: 'tea', label: 'Угостить часовщика чаем', effects: { warmth: 2 }, sparks: 3, next: 'tower' },
        { id: 'key', label: 'Подобрать ключ', effects: { wit: 1 }, sparks: 2, next: 'tower' },
        { id: 'run', label: 'Бежать к башне', effects: { time: 2 }, sparks: 2, next: 'tower' },
      ],
    },
    {
      id: 'tower', title: 'Часовая башня', text: 'Ветер качает колокол. Как разбудить город?',
      choices: [
        { id: 'help', label: 'Позвать часовщика', requires: { warmth: 1 }, effects: {}, sparks: 2, next: 'warm' },
        { id: 'bell', label: 'Ударить в колокол', effects: {}, sparks: 1, next: 'surprise' },
      ],
    },
  ],
  endings: [
    { id: 'warm', rank: 1, title: 'Тёплый вечер', text: 'Часовщик завёл часы, и под бой курантов на площади зажглась ёлка!', sparks: 10 },
    { id: 'surprise', rank: 2, title: 'Сюрприз под ёлкой', text: 'От звона с веток осыпался снег. Под ёлкой — подарки для всего города!', sparks: 8 },
  ],
};
