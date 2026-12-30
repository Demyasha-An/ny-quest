import { loadContent } from '../../server/content.ts';
import type { BasicMove, Content, Hero, Move } from '../../src/core/index.ts';

/** Настоящий набор квестов из content/. */
export const content: Content = loadContent();

function hero(id: string, name: string, style: BasicMove, pattern: Move[]): Hero {
  return {
    id,
    name,
    title: `Победитель: ${name}`,
    trophy: `Трофей: ${name}`,
    trophyIcon: '🎁',
    style,
    moves: { warmth: 'Согревает', time: 'Успевает', wit: 'Перехитрит' },
    signature: { name: 'Коронный ход', text: 'Герой делает свой коронный ход.' },
    pattern,
    intro: 'Герой выходит на поединок.',
    win: 'Герой уступает.',
    lose: 'Герой побеждает.',
    tie: 'Ничья.',
    art: 'square',
  };
}

/** Маленький набор для проверок движка: два квеста, у первого четыре концовки. */
export const demo: Content = {
  version: 2,
  title: 'Тест',
  quests: [
    {
      id: 'first',
      title: 'Первый',
      description: 'Описание первого квеста',
      cover: 'square',
      start: 'one',
      scenes: [
        {
          id: 'one',
          title: 'Один',
          text: 'Первая сцена',
          art: 'square',
          choices: [
            { id: 'warm', label: 'Тепло', effects: { warmth: 2 }, sparks: 10, next: 'two' },
            { id: 'time', label: 'Время', effects: { time: 2 }, sparks: 10, next: 'two' },
            { id: 'wit', label: 'Смекалка', effects: { wit: 2 }, sparks: 10, next: 'two' },
            { id: 'kind', label: 'Добро', effects: { wit: 2 }, sparks: 12, next: 'two', secretStep: 1 },
          ],
        },
        {
          id: 'two',
          title: 'Два',
          text: 'Вторая сцена',
          art: 'square',
          choices: [
            { id: 'good', label: 'Хорошо', effects: {}, sparks: 10, next: 'first_good', requires: { wit: 2 } },
            { id: 'fast', label: 'Быстро', effects: {}, sparks: 10, next: 'first_fast', requires: { time: 2 } },
            { id: 'any', label: 'Как есть', effects: {}, sparks: 10, next: 'first_plain' },
            { id: 'secret', label: 'Чудо', effects: {}, sparks: 10, next: 'first_secret', requires: { secret: 1 } },
          ],
        },
      ],
      endings: [
        { id: 'first_good', title: 'Хорошо', text: 'Хорошая концовка', rank: 1, sparks: 40, art: 'square' },
        { id: 'first_fast', title: 'Быстро', text: 'Быстрая концовка', rank: 2, sparks: 30, art: 'square' },
        { id: 'first_plain', title: 'Обычно', text: 'Обычная концовка', rank: 3, sparks: 20, art: 'square' },
        { id: 'first_secret', title: 'Чудо', text: 'Секретная концовка', rank: 4, sparks: 80, secret: true, art: 'square' },
      ],
    },
    {
      id: 'second',
      title: 'Второй',
      description: 'Описание второго квеста',
      cover: 'yard',
      start: 'only',
      scenes: [
        {
          id: 'only',
          title: 'Одна',
          text: 'Единственная сцена',
          art: 'yard',
          choices: [
            { id: 'go', label: 'Вперёд', effects: {}, sparks: 10, next: 'second_end' },
            { id: 'stay', label: 'Остаться', effects: {}, sparks: 10, next: 'second_end' },
          ],
        },
      ],
      endings: [
        { id: 'second_end', title: 'Финал', text: 'Финал второго квеста', rank: 1, sparks: 30, art: 'yard' },
      ],
    },
  ],
  daily: [{ day: 1, sparks: 20 }, { day: 2, sparks: 30 }],
  sparks: { newEnding: 25, repeatEnding: 10, questComplete: 100, streakBonus: 5, maxStreakBonusSteps: 2, referral: 30, invited: 50 },
  rewards: [
    { id: 'cheap', title: 'Дешёвая награда', description: 'Награда за сто искр', price: 100, icon: '🎁' },
    { id: 'expensive', title: 'Дорогая награда', description: 'Награда за триста искр', price: 300, icon: '💎' },
    {
      id: 'trophy', title: 'Награда за победу', description: 'Открывается победой над героем', price: 0, icon: '🏆',
      when: { type: 'heroWin', hero: 'first-hero' }, unlock: 'Победи первого героя',
    },
  ],
  achievements: [
    { id: 'first-ending', title: 'Первая концовка', description: 'Найти первую концовку', icon: '🎄', sparks: 20, when: { type: 'endings', count: 1 } },
    { id: 'first-quest', title: 'Первый квест', description: 'Найти все концовки первого квеста', icon: '⭐', sparks: 40, when: { type: 'questEndings', quest: 'first', count: 4 } },
    { id: 'rich', title: 'Богач', description: 'Заработать двести искр', icon: '✨', sparks: 50, when: { type: 'earned', sparks: 200 } },
    { id: 'duelist', title: 'Дуэлянт', description: 'Одержать первую победу', icon: '❄️', sparks: 50, when: { type: 'duelWins', count: 1 } },
    { id: 'hero-first', title: 'Трофей первого героя', description: 'Победить первого героя', icon: '🧤', sparks: 100, when: { type: 'heroWin', hero: 'first-hero' } },
  ],
  battles: {
    rules: { entry: 100, win: 60, cupEntry: 300, hearts: 3, maxRounds: 5, dailyLimit: 2 },
    heroes: [hero('first-hero', 'Первый герой', 'warmth', ['warmth', 'time', 'wit']), hero('second-hero', 'Второй герой', 'time', ['time', 'signature'])],
    cup: ['first-hero', 'second-hero'],
  },
};
