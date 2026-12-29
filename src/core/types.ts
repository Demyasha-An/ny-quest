// Контракт игры. Формы менять только вместе с docs/contract.md.

export type StatKey = 'warmth' | 'time' | 'wit';
export type Stats = Record<StatKey, number>;

/** Минимальные значения, при которых выбор доступен. */
export interface Requirement {
  warmth?: number;
  time?: number;
  wit?: number;
  secret?: number;
}

export interface Choice {
  id: string;
  label: string;
  /** Изменение показателей при выборе. */
  effects: Partial<Stats>;
  /** Искры за сам выбор. */
  sparks: number;
  /** id следующей сцены или концовки. */
  next: string;
  requires?: Requirement;
  /** Если задано, выбор продвигает секретную цепочку до этого значения. */
  secretStep?: number;
}

export interface Scene {
  id: string;
  title: string;
  text: string;
  choices: Choice[];
}

export interface Ending {
  id: string;
  title: string;
  text: string;
  rank: number;
  /** Искры за достижение концовки. */
  sparks: number;
  secret?: boolean;
}

export interface DailyGift {
  /** День кампании, 1..N. */
  day: number;
  sparks: number;
  hint?: string;
}

export interface Content {
  version: number;
  title: string;
  /** id первой сцены. */
  start: string;
  scenes: Scene[];
  endings: Ending[];
  daily: DailyGift[];
  /** Искры за первую находку концовки. */
  newEndingSparks: number;
  /** Бонус за серию: min(streak - 1, maxStreakBonusSteps) * streakBonusSparks. */
  streakBonusSparks: number;
  maxStreakBonusSteps: number;
  /** Искры за приглашённого друга. */
  referralSparks: number;
}

export interface DailyState {
  /** YYYY-MM-DD последнего полученного подарка. */
  lastDate: string | null;
  streak: number;
  /** Сколько подарков получено всего. */
  days: number;
}

export interface GameState {
  contentVersion: number;
  /** Текущая сцена; null — игрок не в забеге. */
  sceneId: string | null;
  stats: Stats;
  sparks: number;
  /** id найденных концовок, в порядке открытия, без повторов. */
  endings: string[];
  /** Прогресс секретной цепочки. */
  secret: number;
  /** Завершённые забеги. */
  runs: number;
  lastEndingId: string | null;
  daily: DailyState;
  referrals: number;
}

export type GameEvent =
  | { type: 'start' }
  | { type: 'choose'; choiceId: string }
  | { type: 'claimDaily'; date: string; day: number }
  | { type: 'referral' };

export interface EventResult {
  sparksGained: number;
  /** Концовка, достигнутая этим событием. */
  ending: Ending | null;
  /** true, если концовка найдена впервые. */
  newEnding: boolean;
  /** Подарок дня, если событие — claimDaily. */
  gift: DailyGift | null;
  /** true, если секретная цепочка продвинулась. */
  secretAdvanced: boolean;
  /** true, если забег завершён этим событием. */
  finished: boolean;
}

export type ApplyResult =
  | { ok: true; state: GameState; result: EventResult }
  | { ok: false; error: string };

export interface RewardEligibility {
  /** Найдена хотя бы одна концовка. */
  basic: boolean;
  /** Найдены все концовки. */
  secret: boolean;
}
