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
  /** Искры приглашённому при первом входе по приглашению. */
  invited: number;
}

export interface Content {
  arcadeOnly?: boolean;
  version: number;
  title: string;
  /** Порядок списка задаёт порядок открытия квестов. */
  quests: Quest[];
  daily: DailyGift[];
  sparks: Sparks;
  /** Магазин наград: каждый пункт выдаёт промокод из своего пула. */
  rewards: Reward[];
  achievements: Achievement[];
  battles: Battles;
}

export interface Reward {
  id: string;
  /** Сколько всего таких наград может быть выдано за кампанию. */
  limit: number;
  benefit?: { type: 'days' | 'devices' | 'points'; value: number };
  title: string;
  description: string;
  /** Цена в искрах. */
  price: number;
  /** Эмодзи для карточки. */
  icon: string;
  /** Награда не покупается, а открывается достижением: цена при этом 0. */
  when?: Condition;
  /** Что нужно сделать, чтобы награда открылась. */
  unlock?: string;
}

export type Condition =
  | { type: 'clicker' }
  | { type: 'endings'; count: number }
  | { type: 'secretEndings'; count: number }
  | { type: 'allEndings' }
  | { type: 'allSecrets' }
  | { type: 'quests'; count: number }
  | { type: 'allQuests' }
  | { type: 'questEndings'; quest: string; count: number }
  | { type: 'streak'; days: number }
  | { type: 'gifts'; days: number }
  | { type: 'referrals'; count: number }
  | { type: 'earned'; sparks: number }
  | { type: 'duelWins'; count: number }
  | { type: 'winStreak'; count: number }
  | { type: 'heroWin'; hero: string }
  | { type: 'heroWins'; count: number }
  | { type: 'cupWin' };

/** Ход поединка: три показателя игры и коронный приём. */
export type BasicMove = 'warmth' | 'time' | 'wit';
export type Move = BasicMove | 'signature';

export interface BattleRules {
  /** Цена входа в поединок. */
  entry: number;
  /** Искры за победу. */
  win: number;
  /** Цена входа в кубок. */
  cupEntry: number;
  /** Предел раундов в поединке. */
  rounds: number;
  /** Побед в раундах для досрочного завершения поединка. */
  winsNeeded: number;
  /** Поединков в сутки. */
  dailyLimit: number;
}

export interface Hero {
  id: string;
  name: string;
  /** Титул победителя. */
  title: string;
  /** Трофей, который забирает победитель. */
  trophy: string;
  trophyIcon: string;
  /** Основной ход, если в почерке нет базовых ходов. */
  style: BasicMove;
  /** Реплики ходов. */
  moves: Record<BasicMove, string>;
  signature: { name: string; text: string };
  /** Почерк: ходы по раундам, повторяются по кругу. */
  pattern: Move[];
  intro: string;
  win: string;
  lose: string;
  tie: string;
  /** Ключ иллюстрации из библиотеки src/ui/art. */
  art: string;
}

export interface Battles {
  rules: BattleRules;
  heroes: Hero[];
  /** id героев — этапов кубка, по порядку. */
  cup: string[];
}

export interface RoundLog {
  round: number;
  mine: BasicMove;
  theirs: BasicMove;
  outcome: 'win' | 'lose' | 'tie';
  mineWins: number;
  theirsWins: number;
}

export interface DuelState {
  mode: 'duel' | 'cup';
  heroId: string;
  /** Этап кубка, с нуля. */
  stage: number;
  /** Сыграно раундов. */
  round: number;
  wins: number;
  losses: number;
  log: RoundLog[];
  /** Сколько искр уплачено за вход: возвращается при ничьей. */
  entry: number;
}

export interface BattleProgress {
  wins: number;
  losses: number;
  draws: number;
  /** Текущая серия побед. */
  streak: number;
  /** Лучшая серия. */
  best: number;
  /** id побеждённых героев. */
  heroes: string[];
  /** Дата МСК последнего поединка. */
  day: string | null;
  /** Поединков за эту дату. */
  today: number;
  cup: boolean;
  /** Текущий поединок. */
  duel: DuelState | null;
}

export interface BattleResult {
  heroId: string;
  mode: 'duel' | 'cup';
  stage: number;
  round: RoundLog;
  /** Поединок или этап кубка закончен этим ходом. */
  finished: boolean;
  outcome: 'win' | 'lose' | 'tie' | null;
  /** true, если дальше идёт следующий этап кубка. */
  nextStage: boolean;
  /** true, если этим ходом выигран весь кубок. */
  cup: boolean;
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string;
  /** Искры за получение. */
  sparks: number;
  when: Condition;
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
  /** id выборов, за которые уже начислены искры: повторный выбор не оплачивается. */
  paid: string[];
}

export interface GameState {
  contentVersion: number;
  /** Квест текущего забега; null — игрок не в забеге. */
  questId: string | null;
  /** Текущая сцена; null — игрок не в забеге. */
  sceneId: string | null;
  stats: Stats;
  /** Текущий баланс искр. */
  sparks: number;
  /** Всего заработано искр, включая бонусы достижений. */
  earned: number;
  /** id найденных концовок всех квестов, в порядке открытия, без повторов. */
  endings: string[];
  /** id полученных достижений. */
  achievements: string[];
  quests: Record<string, QuestProgress>;
  /** Завершённые забеги всех квестов. */
  runs: number;
  lastEndingId: string | null;
  daily: DailyState;
  clicker: { date: string | null; count: number; lastTap: number; unlocked: boolean };
  auroraDay: string | null;
  auroraRound: { seed: number; started: number; date: string } | null;
  referrals: number;
  battle: BattleProgress;
}

export type GameEvent =
  | { type: 'tap'; date: string; now: number }
  | { type: 'start'; questId: string }
  | { type: 'choose'; choiceId: string }
  | { type: 'claimDaily'; date: string; day: number }
  | { type: 'referral' }
  | { type: 'invited' }
  | { type: 'auroraStart'; seed: number; now: number; date: string }
  | { type: 'auroraFinish'; seed: number; now: number; date: string; hits: import('./aurora.ts').AuroraHit[] }
  | { type: 'duel'; heroId: string; mode: 'duel' | 'cup'; date: string }
  | { type: 'round'; move: Move };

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
  /** Достижения, полученные этим событием. */
  achievements: Achievement[];
  /** Итог хода в поединке, если событие — duel или round. */
  battle: BattleResult | null;
}

export type ApplyResult =
  | { ok: true; state: GameState; result: EventResult }
  | { ok: false; error: string };

export type PurchaseResult =
  | { ok: true; state: GameState; reward: Reward }
  | { ok: false; error: 'unknown_reward' | 'not_enough_sparks' | 'reward_locked' };

export interface QuestStatus {
  id: string;
  found: number;
  total: number;
  /** Квест открыт, если он первый или в предыдущем найдена хотя бы одна концовка. */
  unlocked: boolean;
  completed: boolean;
}
