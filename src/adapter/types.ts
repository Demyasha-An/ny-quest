import type { Content, EventResult, GameEvent, GameState } from '../core/types.ts';

/**
 * Состояние награды магазина:
 * locked — не хватает искр; available — можно забрать; claimed — код уже получен;
 * empty — искр хватает, но промокоды этого вида закончились.
 */
export type RewardState = 'locked' | 'available' | 'claimed' | 'empty';

export type Subscription =
  | { status: 'disabled' | 'unavailable' | 'missing' }
  | { status: 'active' | 'inactive'; expiresAt: string | null };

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
  /** Временный открытый режим: награды выдаются тестовыми кодами. */
  testCodes?: boolean;
}

export type Stock = { left: number; limit: number; test: boolean };
export interface Bootstrap {
  /** Статус подписки на момент ответа; награды выдаются только при active. */
  subscription?: Subscription;
  stock?: Record<string, Stock>;
  player: Player;
  content: Content;
  state: GameState;
  /** Состояние каждой награды магазина по её id. */
  rewards: Record<string, RewardState>;
  /** Промокоды, которые игрок уже получил, по id награды. */
  codes?: Record<string, string>;
  config: GameConfig;
}

export interface EventResponse {
  stock?: Record<string, Stock>;
  state: GameState;
  result: EventResult;
  rewards: Record<string, RewardState>;
}

export interface ClaimResponse {
  stock?: Record<string, Stock>;
  code: string;
  /** Состояние после списания цены. */
  state: GameState;
  rewards: Record<string, RewardState>;
}

/** Всё, что зависит от окружения. Игра знает только этот интерфейс. */
export interface GameAdapter {
  readonly kind: 'telegram' | 'dev';
  subscription?(): Promise<Subscription>;
  bootstrap(): Promise<Bootstrap>;
  send(event: GameEvent): Promise<EventResponse>;
  /** Покупка награды за искры: списывает цену и выдаёт промокод. */
  claim(rewardId: string): Promise<ClaimResponse>;
  /** Сброс прогресса игрока; доступен тестовому аккаунту. */
  reset?(): Promise<Bootstrap>;
  share(text: string, url: string): void;
  openUrl(url: string): void;
}
