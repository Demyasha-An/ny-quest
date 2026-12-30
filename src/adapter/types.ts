import type { Content, EventResult, GameEvent, GameState } from '../core/types.ts';

/**
 * Статус подписки игрока в Rezeis:
 * active — активная и не пробная, inactive — есть, но не подходит, missing — нет,
 * disabled — проверка не настроена, unavailable — панель не ответила.
 */
export type Subscription =
  | { status: 'disabled' | 'unavailable' | 'missing' }
  | { status: 'active' | 'inactive'; expiresAt: string | null; trial: boolean };

export interface Player {
  id: string;
  name: string;
  /** Тестовый аккаунт: играет без ограничений кампании, не попадает в статистику и розыгрыш. */
  superuser?: boolean;
}

export interface GameConfig {
  /** Дата сервера YYYY-MM-DD (МСК). */
  today: string;
  /** День кампании 1..N; 0 — вне кампании. */
  day: number;
  /** ISO дата розыгрыша призов. */
  drawAt: string;
  /** Дата старта кампании YYYY-MM-DD (МСК). */
  startDate: string;
  cabinetUrl: string;
  /** Ссылка на Telegram-канал, подписка на который обязательна. */
  channelUrl: string;
  /** Ссылка-приглашение в бота; пустая строка, если имя бота неизвестно. */
  inviteUrl: string;
  campaignActive: boolean;
  /** Временный открытый режим: проверка участия отключена. */
  openAccess: boolean;
  trainingOnly?: boolean;
}

export interface Bootstrap {
  player: Player;
  content: Content;
  state: GameState;
  subscription?: Subscription;
  /** Баллы, которые ещё не перенесены в кабинет. */
  pendingPoints?: number;
  earnedDays?: number;
  pendingDays?: number;
  /** Коды, которые игрок уже получил: призы розыгрыша и выдачи прошлых версий. */
  codes?: Record<string, string>;
  config: GameConfig;
}

export interface EventResponse {
  state: GameState;
  result: EventResult;
}

export interface LeaderboardEntry {
  place: number;
  name: string;
  catches: number;
}

export interface Leaderboard {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  total: number;
}

export interface MyPrize {
  place: number;
  prizeId: string;
  code: string;
}

export interface Prizes {
  /** Призы из контента. */
  list: Content['prizes'];
  drawAt: string;
  drawn: boolean;
  mine: MyPrize | null;
}

/** Всё, что зависит от окружения. Игра знает только этот интерфейс. */
export interface GameAdapter {
  readonly kind: 'telegram' | 'dev';
  bootstrap(): Promise<Bootstrap>;
  send(event: GameEvent): Promise<EventResponse>;
  leaderboard(): Promise<Leaderboard>;
  prizes(): Promise<Prizes>;
  subscription(): Promise<Subscription>;
  /** Сброс прогресса игрока; доступен тестовому аккаунту. */
  reset?(): Promise<Bootstrap>;
  share(text: string, url: string): void;
  openUrl(url: string): void;
}
