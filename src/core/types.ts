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
  effects: Partial<Stats>;
  /** Искры за выбор. Начисляются только на первом прохождении квеста. */
  sparks: number;
  /** id следующей сцены или концовки этого квеста. */
  next: string;
  requires?: Requirement;
  /** Если задано, выбор продвигает секретную цепочку до этого значения. */
  secretStep?: number;
}

export interface Scene {
  id: string;
  title: string;
  text: string;
  /** Ключ иллюстрации из библиотеки src/ui/art. */
  art: string;
  choices: Choice[];
}

export interface Ending {
  /** Глобально уникальный id: найденные концовки хранятся одним списком. */
  id: string;
  title: string;
  text: string;
  rank: number;
  /** Искры за первое нахождение. */
  sparks: number;
  secret?: boolean;
  /** Ключ иллюстрации из библиотеки src/ui/art. */
  art: string;
}

export interface Quest {
  id: string;
  title: string;
  description: string;
  /** Ключ обложки из библиотеки src/ui/art. */
  cover: string;
  /** id первой сцены. */
  start: string;
  scenes: Scene[];
  endings: Ending[];
}

export interface DailyGift {
  /** День кампании, 1..N. */
  day: number;
  sparks: number;
  hint?: string;
}

export interface Sparks {
  /** Бонус за первую находку концовки. */
  newEnding: number;
  /** Искры за повторное нахождение концовки. */
  repeatEnding: number;
  /** Бонус за первую находку всех концовок квеста. */
  questComplete: number;
  /** Бонус за серию: min(streak - 1, maxStreakBonusSteps) * streakBonus. */
  streakBonus: number;
  maxStreakBonusSteps: number;
  /** Искры за приглашённого друга. */
  referral: number;
}

export interface Content {
  version: number;
  title: string;
  /** Порядок списка задаёт порядок открытия квестов. */
  quests: Quest[];
  daily: DailyGift[];
  sparks: Sparks;
  /** Цена промокодов в искрах. */
  rewards: { basic: { sparks: number }; secret: { sparks: number } };
}

export interface DailyState {
  /** YYYY-MM-DD последнего полученного подарка. */
  lastDate: string | null;
  streak: number;
  /** Сколько подарков получено всего. */
  days: number;
}

export interface QuestProgress {
  /** Завершённые забеги этого квеста. */
  runs: number;
  /** Прогресс секретной цепочки текущего забега. */
  secret: number;
}

export interface GameState {
  contentVersion: number;
  /** Квест текущего забега; null — игрок не в забеге. */
  questId: string | null;
  /** Текущая сцена; null — игрок не в забеге. */
  sceneId: string | null;
  stats: Stats;
  sparks: number;
  /** id найденных концовок всех квестов, в порядке открытия, без повторов. */
  endings: string[];
  quests: Record<string, QuestProgress>;
  /** Завершённые забеги всех квестов. */
  runs: number;
  lastEndingId: string | null;
  daily: DailyState;
  referrals: number;
}

export type GameEvent =
  | { type: 'start'; questId: string }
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
  /** true, если этим событием найдены все концовки квеста. */
  questCompleted: boolean;
  /** id квеста, который открылся этим событием. */
  unlockedQuest: string | null;
}

export type ApplyResult =
  | { ok: true; state: GameState; result: EventResult }
  | { ok: false; error: string };

export interface RewardEligibility {
  basic: boolean;
  secret: boolean;
}

export interface QuestStatus {
  id: string;
  found: number;
  total: number;
  /** Квест открыт, если он первый или в предыдущем найдена хотя бы одна концовка. */
  unlocked: boolean;
  completed: boolean;
}
