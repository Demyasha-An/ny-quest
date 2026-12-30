import { getHero, getQuest } from './engine.ts';
import type {
  BattleProgress, Content, DailyState, DuelState, GameState, Move, QuestProgress, RoundLog, Stats,
} from './types.ts';

const MOVES: Move[] = ['warmth', 'time', 'wit', 'signature'];
const OUTCOMES = ['win', 'lose', 'tie'] as const;

function emptyBattle(): BattleProgress {
  return {
    wins: 0, losses: 0, draws: 0, streak: 0, best: 0,
    heroes: [], day: null, today: 0, cup: false, duel: null,
  };
}

/** Незаконченный поединок переносится, если герой известен и поля похожи на настоящие. */
function duelOf(content: Content, value: unknown): DuelState | null {
  if (!isRecord(value)) return null;
  const hero = getHero(content, typeof value.heroId === 'string' ? value.heroId : null);
  if (!hero) return null;
  const { rules, cup } = content.battles;
  const log: RoundLog[] = Array.isArray(value.log)
    ? value.log.flatMap(item => {
      if (!isRecord(item)) return [];
      const mine = item.mine as Move;
      const theirs = item.theirs as Move;
      const outcome = item.outcome as typeof OUTCOMES[number];
      if (!MOVES.includes(mine) || !MOVES.includes(theirs) || !OUTCOMES.includes(outcome)) return [];
      return [{
        round: num(item.round), mine, theirs, outcome,
        mineHearts: num(item.mineHearts), theirsHearts: num(item.theirsHearts),
      }];
    })
    : [];
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max);
  return {
    mode: value.mode === 'cup' ? 'cup' : 'duel',
    heroId: hero.id,
    stage: clamp(num(value.stage), Math.max(0, cup.length - 1)),
    round: num(value.round),
    hearts: clamp(num(value.hearts) || rules.hearts, rules.hearts),
    theirs: clamp(num(value.theirs) || rules.hearts, rules.hearts),
    charge: clamp(num(value.charge), 2),
    theirsCharge: clamp(num(value.theirsCharge), 2),
    log,
    entry: num(value.entry),
  };
}

export function createInitialState(content: Content): GameState {
  return {
    contentVersion: content.version,
    questId: null,
    sceneId: null,
    stats: { warmth: 0, time: 0, wit: 0 },
    sparks: 0,
    earned: 0,
    endings: [],
    achievements: [],
    quests: {},
    runs: 0,
    lastEndingId: null,
    daily: { lastDate: null, streak: 0, days: 0 },
    referrals: 0,
    battle: emptyBattle(),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function num(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 1_000_000 ? value : 0;
}

/**
 * Приводит сохранённое состояние к текущей версии.
 * Версия 1 хранила один квест: сцена, показатели и секрет лежали в корне.
 */
export function migrateState(content: Content, raw: unknown): GameState {
  const initial = createInitialState(content);
  if (!isRecord(raw)) return initial;
  const first = content.quests[0]?.id ?? '';
  const rawQuests = raw.quests;
  const quests: Record<string, QuestProgress> = {};

  let questId: string | null = null;
  let sceneId: string | null = null;
  const paidOf = (questId: string, value: unknown): string[] => {
    const quest = getQuest(content, questId);
    if (!quest || !isRecord(value) || !Array.isArray(value.paid)) return [];
    return value.paid.filter((id): id is string =>
      typeof id === 'string' && quest.scenes.some(scene => scene.choices.some(choice => choice.id === id)));
  };
  if (isRecord(rawQuests)) {
    for (const [id, value] of Object.entries(rawQuests)) {
      if (isRecord(value) && getQuest(content, id)) {
        quests[id] = { runs: num(value.runs), secret: num(value.secret), paid: paidOf(id, value) };
      }
    }
    if (typeof raw.questId === 'string' && getQuest(content, raw.questId)) questId = raw.questId;
    if (questId && typeof raw.sceneId === 'string' && getQuest(content, questId)?.scenes.some(scene => scene.id === raw.sceneId)) {
      sceneId = raw.sceneId;
    }
  } else {
    quests[first] = { runs: num(raw.runs), secret: num(raw.secret), paid: [] };
    if (typeof raw.sceneId === 'string' && getQuest(content, first)?.scenes.some(scene => scene.id === raw.sceneId)) {
      questId = first;
      sceneId = raw.sceneId;
    }
  }

  const endings = Array.isArray(raw.endings)
    ? raw.endings.filter((id): id is string =>
      typeof id === 'string' && content.quests.some(quest => quest.endings.some(ending => ending.id === id)))
    : [];

  const stats: Stats = isRecord(raw.stats)
    ? { warmth: num(raw.stats.warmth), time: num(raw.stats.time), wit: num(raw.stats.wit) }
    : initial.stats;
  const daily: DailyState = isRecord(raw.daily)
    ? {
      lastDate: typeof raw.daily.lastDate === 'string' ? raw.daily.lastDate : null,
      streak: num(raw.daily.streak),
      days: num(raw.daily.days),
    }
    : initial.daily;

  const known = new Set(content.achievements.map(achievement => achievement.id));
  const achievements = Array.isArray(raw.achievements)
    ? raw.achievements.filter((id): id is string => typeof id === 'string' && known.has(id))
    : [];
  const sparks = num(raw.sparks);

  const heroIds = new Set(content.battles.heroes.map(hero => hero.id));
  const rawBattle = isRecord(raw.battle) ? raw.battle : {};
  const battle: BattleProgress = {
    wins: num(rawBattle.wins),
    losses: num(rawBattle.losses),
    draws: num(rawBattle.draws),
    streak: num(rawBattle.streak),
    best: num(rawBattle.best),
    heroes: Array.isArray(rawBattle.heroes)
      ? rawBattle.heroes.filter((id): id is string => typeof id === 'string' && heroIds.has(id))
      : [],
    day: typeof rawBattle.day === 'string' ? rawBattle.day : null,
    today: num(rawBattle.today),
    cup: rawBattle.cup === true,
    duel: duelOf(content, rawBattle.duel),
  };

  return {
    contentVersion: content.version,
    questId,
    sceneId,
    stats,
    sparks,
    // У старых состояний счётчика заработка нет: считаем им баланс.
    earned: num(raw.earned) || sparks,
    endings,
    achievements,
    quests,
    runs: num(raw.runs),
    lastEndingId: typeof raw.lastEndingId === 'string' && endings.includes(raw.lastEndingId) ? raw.lastEndingId : null,
    daily,
    referrals: num(raw.referrals),
    battle,
  };
}
