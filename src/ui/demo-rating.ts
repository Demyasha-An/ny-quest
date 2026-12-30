import type { GameConfig, Leaderboard } from '../adapter/types.ts';

export function trainingRating(config: Pick<GameConfig, 'openAccess' | 'today' | 'startDate'>) {
  return config.openAccess && config.today < config.startDate;
}

/** Демонстрационные данные не смешиваются с результатами сервера. */
export function demoRating(): Leaderboard {
  const names = [
    'Северный Лис', 'Мандаринка', 'Снежный Барс', 'Алиса', 'Иней',
    'Полярник', 'Вы', 'Ника', 'Комета', 'Снегирь',
    'Белая Ночь', 'Клевер', 'Тимур', 'Звёздочка', 'Луна',
    'Кедр', 'Лёва', 'Тайга', 'Мята', 'Арчи',
  ];
  const scores = [425, 398, 375, 360, 342, 311, 296, 280, 280, 254, 230, 215, 187, 165, 143, 126, 111, 98, 76, 52];
  const top = names.map((name, i) => ({ place: i + 1, name, catches: scores[i]! }));
  return { top, me: top[6]!, total: top.length };
}
