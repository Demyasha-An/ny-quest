import type {
  Achievement, ApplyResult, BasicMove, Choice, Condition, Content, DuelState, EventResult, GameEvent, GameState, Hero,
  Move, PurchaseResult, Quest, QuestStatus, RoundLog, Scene, Stats,
} from './types.ts';

/** Кто кого одолевает: тепло — смекалку, смекалка — время, время — тепло. */
const BEATS: Record<BasicMove, BasicMove> = { warmth: 'wit', wit: 'time', time: 'warmth' };
const BASIC: BasicMove[] = ['warmth', 'time', 'wit'];

export function getQuest(content: Content, id: string | null): Quest | null {
  if (id === null) return null;
  return content.quests.find(quest => quest.id === id) ?? null;
}

export function getHero(content: Content, id: string | null): Hero | null {
  if (id === null) return null;
  return content.battles.heroes.find(hero => hero.id === id) ?? null;
}

export function currentScene(content: Content, state: GameState): Scene | null {
  const quest = getQuest(content, state.questId);
  return quest?.scenes.find(scene => scene.id === state.sceneId) ?? null;
}

/** Выбор доступен, если все заданные пороги выполнены. */
export function unlocked(choice: Choice, stats: Stats, secret: number): boolean {
  const r = choice.requires;
  return !r || (
    (r.warmth === undefined || stats.warmth >= r.warmth) &&
    (r.time === undefined || stats.time >= r.time) &&
    (r.wit === undefined || stats.wit >= r.wit) &&
    (r.secret === undefined || secret >= r.secret)
  );
}

export function availableChoices(content: Content, state: GameState): Choice[] {
  const quest = getQuest(content, state.questId);
  if (!quest) return [];
  const secret = state.quests[quest.id]?.secret ?? 0;
  return quest.scenes.find(scene => scene.id === state.sceneId)?.choices
    .filter(choice => unlocked(choice, state.stats, secret)) ?? [];
}

export function questStatuses(content: Content, state: GameState): QuestStatus[] {
  return content.quests.map((quest, index) => {
    const found = quest.endings.filter(ending => state.endings.includes(ending.id)).length;
    const previous = content.quests[index - 1];
    return {
      id: quest.id,
      found,
      total: quest.endings.length,
      unlocked: !previous || previous.endings.some(ending => state.endings.includes(ending.id)),
      completed: quest.endings.length > 0 && found === quest.endings.length,
    };
  });
}

/** Исход раунда: одинаковые ходы — ничья, коронный приём бьёт всё, кроме приёма. */
export function judge(mine: Move, theirs: Move): 'win' | 'lose' | 'tie' {
  if (mine === theirs) return 'tie';
  if (mine === 'signature') return 'win';
  if (theirs === 'signature') return 'lose';
  return BEATS[mine] === theirs ? 'win' : 'lose';
}

/** Ход соперника по его почерку: приём срабатывает, только когда накоплен заряд. */
export function foeMove(hero: Hero, duel: DuelState): Move {
  const wanted = hero.pattern[duel.round % hero.pattern.length] ?? hero.style;
  if (wanted === 'signature') return duel.theirsCharge >= 2 ? 'signature' : hero.style;
  return wanted;
}

/** Ходы игрока: коронный приём открывается при заряде 2. */
export function availableMoves(duel: DuelState): Move[] {
  return duel.charge >= 2 ? [...BASIC, 'signature'] : [...BASIC];
}

/** id наград, которые открыты и на которые хватает искр. */
export function affordable(content: Content, state: GameState): string[] {
  return content.rewards
    .filter(reward => reward.price <= state.sparks && (!reward.when || holds(content, state, reward.when)))
    .map(reward => reward.id);
}

/** Покупка награды: списывает цену с баланса. Промокод выдаёт сервер. */
export function purchase(content: Content, state: GameState, rewardId: string): PurchaseResult {
  const reward = content.rewards.find(item => item.id === rewardId);
  if (!reward) return { ok: false, error: 'unknown_reward' };
  if (reward.when && !holds(content, state, reward.when)) return { ok: false, error: 'reward_locked' };
  if (state.sparks < reward.price) return { ok: false, error: 'not_enough_sparks' };
  return { ok: true, reward, state: { ...state, sparks: state.sparks - reward.price } };
}

function secretEndings(content: Content, state: GameState): number {
  return content.quests.reduce((sum, quest) =>
    sum + quest.endings.filter(ending => ending.secret && state.endings.includes(ending.id)).length, 0);
}

/** Выполнено ли условие достижения или награды. */
export function holds(content: Content, state: GameState, when: Condition): boolean {
  switch (when.type) {
    case 'endings':
      return state.endings.length >= when.count;
    case 'secretEndings':
      return secretEndings(content, state) >= when.count;
    case 'allEndings':
      return content.quests.every(quest => quest.endings.every(ending => state.endings.includes(ending.id)));
    case 'allSecrets':
      return content.quests.every(quest => quest.endings.filter(ending => ending.secret).every(ending => state.endings.includes(ending.id)));
    case 'quests':
      return questStatuses(content, state).filter(status => status.completed).length >= when.count;
    case 'allQuests':
      return questStatuses(content, state).every(status => status.completed);
    case 'questEndings': {
      const quest = getQuest(content, when.quest);
      return !!quest && quest.endings.filter(ending => state.endings.includes(ending.id)).length >= when.count;
    }
    case 'streak':
      return state.daily.streak >= when.days;
    case 'gifts':
      return state.daily.days >= when.days;
    case 'referrals':
      return state.referrals >= when.count;
    case 'earned':
      return state.earned >= when.sparks;
    case 'duelWins':
      return state.battle.wins >= when.count;
    case 'winStreak':
      return state.battle.best >= when.count;
    case 'heroWin':
      return state.battle.heroes.includes(when.hero);
    case 'heroWins':
      return state.battle.heroes.length >= when.count;
    case 'cupWin':
      return state.battle.cup;
  }
}

/** Выдаёт достижения, условия которых выполнены, и начисляет их бонусы. */
function grantAchievements(content: Content, next: GameState, result: EventResult): void {
  const owned = new Set(next.achievements);
  const fresh: Achievement[] = [];
  for (const achievement of content.achievements) {
    if (owned.has(achievement.id) || !holds(content, next, achievement.when)) continue;
    owned.add(achievement.id);
    fresh.push(achievement);
  }
  if (!fresh.length) return;
  next.achievements = [...owned];
  result.achievements = fresh;
  const bonus = fresh.reduce((sum, achievement) => sum + achievement.sparks, 0);
  result.sparksGained += bonus;
  next.sparks += bonus;
  next.earned += bonus;
}

function validDate(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function applyEvent(content: Content, state: GameState, event: GameEvent): ApplyResult {
  const next: GameState = { ...state, quests: { ...state.quests }, battle: { ...state.battle } };
  const result: EventResult = {
    sparksGained: 0, ending: null, newEnding: false, gift: null, secretAdvanced: false,
    finished: false, questCompleted: false, unlockedQuest: null, achievements: [], battle: null,
  };
  /** Сколько искр списано за событие: вход в поединок. Отрицательное значение — возврат. */
  let spent = 0;

  switch (event.type) {
    case 'start': {
      const quest = getQuest(content, event.questId);
      if (!quest) return { ok: false, error: 'unknown_quest' };
      if (!questStatuses(content, state).some(status => status.id === quest.id && status.unlocked)) {
        return { ok: false, error: 'quest_locked' };
      }
      next.questId = quest.id;
      next.sceneId = quest.start;
      next.stats = { warmth: 0, time: 0, wit: 0 };
      next.quests[quest.id] = { runs: state.quests[quest.id]?.runs ?? 0, secret: 0, paid: state.quests[quest.id]?.paid ?? [] };
      break;
    }
    case 'choose': {
      const quest = getQuest(content, state.questId);
      const scene = quest?.scenes.find(item => item.id === state.sceneId);
      if (!quest || !scene) return { ok: false, error: 'not_in_scene' };
      const choice = scene.choices.find(item => item.id === event.choiceId);
      if (!choice) return { ok: false, error: 'unknown_choice' };
      const progress = state.quests[quest.id] ?? { runs: 0, secret: 0, paid: [] };
      if (!unlocked(choice, state.stats, progress.secret)) return { ok: false, error: 'choice_locked' };

      next.stats = {
        warmth: state.stats.warmth + (choice.effects.warmth ?? 0),
        time: state.stats.time + (choice.effects.time ?? 0),
        wit: state.stats.wit + (choice.effects.wit ?? 0),
      };
      // Искры за выбор платятся один раз за квест: рестарт забега не даёт заработать снова.
      const fresh = progress.runs === 0 && !progress.paid.includes(choice.id);
      result.sparksGained = fresh ? choice.sparks : 0;
      const paid = fresh ? [...progress.paid, choice.id] : progress.paid;
      let secret = progress.secret;
      if (choice.secretStep !== undefined && choice.secretStep > secret) {
        secret = choice.secretStep;
        result.secretAdvanced = true;
      }

      const ending = quest.endings.find(item => item.id === choice.next);
      if (!ending) {
        next.sceneId = choice.next;
        next.quests[quest.id] = { runs: progress.runs, secret, paid };
        break;
      }

      next.sceneId = null;
      next.lastEndingId = ending.id;
      next.runs = state.runs + 1;
      next.quests[quest.id] = { runs: progress.runs + 1, secret, paid };
      result.ending = ending;
      result.finished = true;
      if (state.endings.includes(ending.id)) {
        result.sparksGained += content.sparks.repeatEnding;
      } else {
        next.endings = [...state.endings, ending.id];
        result.newEnding = true;
        result.sparksGained += ending.sparks + content.sparks.newEnding;
        if (quest.endings.every(item => next.endings.includes(item.id))) {
          result.questCompleted = true;
          result.sparksGained += content.sparks.questComplete;
        }
        const following = content.quests[content.quests.findIndex(item => item.id === quest.id) + 1];
        if (following && !questStatuses(content, state).some(status => status.id === following.id && status.unlocked)) {
          result.unlockedQuest = following.id;
        }
      }
      break;
    }
    case 'claimDaily': {
      const { date, day } = event;
      if (!validDate(date)) return { ok: false, error: 'bad_date' };
      const gift = content.daily.find(item => item.day === day);
      if (!gift) return { ok: false, error: 'bad_day' };
      const { lastDate, streak, days } = state.daily;
      if (lastDate && date <= lastDate) return { ok: false, error: 'already_claimed' };
      // ISO dates without a time are parsed at UTC midnight, independent of local DST.
      const consecutive = lastDate && Date.parse(date) - Date.parse(lastDate) === 86_400_000;
      next.daily = { lastDate: date, streak: consecutive ? streak + 1 : 1, days: days + 1 };
      result.gift = gift;
      const steps = Math.min(next.daily.streak - 1, content.sparks.maxStreakBonusSteps);
      result.sparksGained = gift.sparks + steps * content.sparks.streakBonus;
      break;
    }
    case 'referral':
      next.referrals++;
      result.sparksGained = content.sparks.referral;
      break;
    case 'invited':
      // Приглашённый друг получает бонус при первом входе по ссылке.
      result.sparksGained = content.sparks.invited;
      break;
    case 'duel': {
      const { heroId, mode, date } = event;
      const { rules, heroes, cup } = content.battles;
      if (state.battle.duel) return { ok: false, error: 'battle_busy' };
      if (!validDate(date) || (state.battle.day && date < state.battle.day)) return { ok: false, error: 'bad_date' };
      const today = state.battle.day === date ? state.battle.today : 0;
      if (today >= rules.dailyLimit) return { ok: false, error: 'daily_limit' };
      if (!getHero(content, heroId)) return { ok: false, error: 'unknown_hero' };
      const cupMode = mode === 'cup';
      // Кубок открывается, когда побеждены все герои, и начинается с первого этапа.
      if (cupMode && (state.battle.heroes.length < heroes.length || cup[0] !== heroId)) {
        return { ok: false, error: 'hero_locked' };
      }
      const price = cupMode ? rules.cupEntry : rules.entry;
      if (state.sparks < price) return { ok: false, error: 'not_enough_sparks' };
      spent = price;
      next.battle = {
        ...state.battle,
        day: date,
        today: today + 1,
        duel: {
          mode: cupMode ? 'cup' : 'duel', heroId, stage: 0, round: 0,
          hearts: rules.hearts, theirs: rules.hearts, charge: 0, theirsCharge: 0, log: [], entry: price,
        },
      };
      break;
    }
    case 'round': {
      const duel = state.battle.duel;
      if (!duel) return { ok: false, error: 'no_duel' };
      const hero = getHero(content, duel.heroId);
      if (!hero) return { ok: false, error: 'unknown_hero' };
      if (!availableMoves(duel).includes(event.move)) return { ok: false, error: 'bad_move' };
      const { rules, cup } = content.battles;

      const theirs = foeMove(hero, duel);
      const outcome = judge(event.move, theirs);
      const hearts = duel.hearts - (outcome === 'lose' ? 1 : 0);
      const theirsHearts = duel.theirs - (outcome === 'win' ? 1 : 0);
      const round = duel.round + 1;
      const log: RoundLog[] = [...duel.log, { round, mine: event.move, theirs, outcome, mineHearts: hearts, theirsHearts }];
      const charge = Math.min(2, duel.charge + 1);
      const theirsCharge = Math.min(2, duel.theirsCharge + 1);
      const over = hearts <= 0 || theirsHearts <= 0 || round >= rules.maxRounds;
      const verdict = hearts > theirsHearts ? 'win' : hearts < theirsHearts ? 'lose' : 'tie';
      const inCup = duel.mode === 'cup';
      const lastStage = duel.stage >= cup.length - 1;
      const nextStage = over && verdict === 'win' && inCup && !lastStage;

      result.battle = {
        heroId: duel.heroId, mode: duel.mode, stage: duel.stage, round: log[log.length - 1]!,
        finished: over, outcome: over ? verdict : null, nextStage, cup: over && verdict === 'win' && inCup && lastStage,
      };

      const battle = { ...state.battle };
      if (!over) {
        battle.duel = { ...duel, round, hearts, theirs: theirsHearts, charge, theirsCharge, log };
      } else if (nextStage) {
        win(battle, duel.heroId, rules.win, result);
        battle.duel = {
          mode: 'cup', heroId: cup[duel.stage + 1]!, stage: duel.stage + 1, round: 0,
          hearts: rules.hearts, theirs: rules.hearts, charge: 0, theirsCharge: 0, log: [], entry: 0,
        };
      } else {
        battle.duel = null;
        if (verdict === 'win') {
          win(battle, duel.heroId, rules.win, result);
          if (inCup) battle.cup = true;
        } else if (verdict === 'lose') {
          battle.losses += 1;
          battle.streak = 0;
        } else {
          // Ничья не прерывает серию и возвращает вход.
          battle.draws += 1;
          spent = -duel.entry;
        }
      }
      next.battle = battle;
      break;
    }
    default:
      return { ok: false, error: 'unknown_event' };
  }
  next.sparks = state.sparks + result.sparksGained - spent;
  next.earned = state.earned + result.sparksGained;
  grantAchievements(content, next, result);
  return { ok: true, state: next, result };
}

/** Победа: серия, лучший результат, трофей героя и искры. */
function win(battle: GameState['battle'], heroId: string, sparks: number, result: EventResult): void {
  battle.wins += 1;
  battle.streak += 1;
  battle.best = Math.max(battle.best, battle.streak);
  if (!battle.heroes.includes(heroId)) battle.heroes = [...battle.heroes, heroId];
  result.sparksGained += sparks;
}
