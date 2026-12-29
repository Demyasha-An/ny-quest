import type { Content, EventResult, GameEvent, GameState } from '../core/types.ts';

export type RewardKind = 'basic' | 'secret';
export type RewardState = 'locked' | 'available' | 'claimed';

export interface Player {
  id: string;
  name: string;
  /** Тестовый аккаунт: играет без ограничений кампании и получает тестовые коды. */
  superuser?: boolean;
}

export interface GameConfig {
  /** Дата сервера YYYY-MM-DD (МСК). */
  today: string;
  /** День кампании 1..N; 0 — вне кампании. */
  day: number;
  /** ISO дата жеребьёвки. */
  drawAt: string;
  /** Дата старта кампании YYYY-MM-DD (МСК). */
  startDate: string;
  cabinetUrl: string;
  /** Ссылка-приглашение в бота; пустая строка, если имя бота неизвестно. */
  inviteUrl: string;
  campaignActive: boolean;
}

export interface Bootstrap {
  player: Player;
  content: Content;
  state: GameState;
  rewards: Record<RewardKind, RewardState>;
  /** Промокоды, которые игрок уже получил. */
  codes?: Partial<Record<RewardKind, string>>;
  config: GameConfig;
}

export interface EventResponse {
  state: GameState;
  result: EventResult;
  rewards: Record<RewardKind, RewardState>;
}

/** Всё, что зависит от окружения. Игра знает только этот интерфейс. */
export interface GameAdapter {
  readonly kind: 'telegram' | 'dev';
  bootstrap(): Promise<Bootstrap>;
  send(event: GameEvent): Promise<EventResponse>;
  claim(kind: RewardKind): Promise<{ code: string }>;
  /** Сброс прогресса игрока; доступен тестовому аккаунту. */
  reset?(): Promise<Bootstrap>;
  share(text: string, url: string): void;
  openUrl(url: string): void;
}
