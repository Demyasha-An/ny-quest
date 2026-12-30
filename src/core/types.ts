export type { Target } from './targets.ts';

/** Тапалка: сколько нажатий нужно за цикл и сколько баллов он приносит. */
export interface TapperRules {
  goal: number;
  points: number;
}

/** Игра «Подари подарок»: попытки, подарки и правила броска. */
export interface GameRules {
  attemptsPerDay: number;
  /** Длительность попытки в секундах. */
  duration: number;
  /** Сколько подарков даётся на попытку. */
  gifts: number;
  /** Минимальное время между бросками. */
  cooldownMs: number;
  /** Сколько летит подарок до приземления. */
  flightMs: number;
  /** Зона попадания вокруг трубы в долях ширины и высоты поля. */
  catchRadius: { x: number; y: number };
}

/** Реферальная программа: баллы за приглашённого друга и условия зачёта. */
export interface ReferralRules {
  inviter: number;
  invited: number;
  /** Сколько нажатий должен сделать друг, чтобы приглашение засчиталось. */
  minTaps: number;
  maxFriends: number;
}

export type Benefit =
  | { type: 'subscription'; months: number }
  | { type: 'days'; value: number }
  | { type: 'discount'; percent: number };

/** Приз за места в рейтинге; выдаётся после розыгрыша. */
export interface Prize {
  id: string;
  /** Диапазон мест включительно. */
  places: [number, number];
  /** Сколько кодов нужно в пуле: равно числу мест. */
  count: number;
  title: string;
  description: string;
  icon: string;
  benefit: Benefit;
}

export interface Content {
  version: number;
  title: string;
  tapper: TapperRules;
  game: GameRules;
  referral: ReferralRules;
  prizes: Prize[];
}

export interface TapperState {
  /** Дата МСК последнего нажатия. */
  date: string | null;
  /** Нажатий в текущем цикле; незавершённый цикл переносится на следующий день. */
  count: number;
  lastTap: number;
  /** Дата, за которую дневная цель уже выполнена и баллы начислены. */
  doneDate: string | null;
}

export interface Best {
  catches: number;
  /** Время сервера, когда попытка закончилась: при равном счёте выше тот, кто раньше. */
  at: number;
}

export interface Round {
  seed: number;
  started: number;
  date: string;
  gifts: number;
  lastThrow: number;
  /** Сколько подарков уже попало в дымоходы. */
  catches: number;
}

export interface GameProgress {
  date: string | null;
  /** Сколько попыток начато за эту дату. */
  attempts: number;
  best: Best | null;
  round: Round | null;
}

export interface GameState {
  contentVersion: number;
  tapper: TapperState;
  game: GameProgress;
  /** Баллы, начисленные по реестру игры. */
  points: number;
  referrals: number;
}

export type GameEvent =
  | { type: 'tap'; date: string; now: number }
  | { type: 'roundStart'; date: string; now: number; seed: number }
  /** Бросок подарка в точку (x, y) на секунде time от начала попытки. */
  | { type: 'throw'; date: string; now: number; seed: number; time: number; x: number; y: number }
  | { type: 'roundFinish'; date: string; now: number; seed: number }
  /** Только сервер: друг подтверждён, пригласившему начисляются баллы. */
  | { type: 'referral' }
  /** Только сервер: приглашённый друг получает свои баллы. */
  | { type: 'invited' };

export interface GameResult {
  /** Бросок: попал ли подарок в дымоход. */
  hit: boolean;
  chimneyId: number | null;
  catches: number;
  giftsLeft: number;
  /** Попытка закончена этим событием. */
  finished: boolean;
  newBest: boolean;
}

export interface EventResult {
  pointsGained: number;
  /** Дневная цель тапалки достигнута этим нажатием. */
  tapperDone: boolean;
  game: GameResult | null;
}

export type ApplyResult =
  | { ok: true; state: GameState; result: EventResult }
  | { ok: false; error: string };
