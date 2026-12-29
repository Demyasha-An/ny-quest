import type {
  ApplyResult, Choice, Content, EventResult, GameEvent, GameState, Quest, QuestStatus, RewardEligibility, Scene, Stats,
} from './types.ts';

export function getQuest(content: Content, id: string | null): Quest | null {
  if (id === null) return null;
  return content.quests.find(quest => quest.id === id) ?? null;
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

export function rewardEligibility(content: Content, state: GameState): RewardEligibility {
  return {
    basic: state.sparks >= content.rewards.basic.sparks,
    secret: state.sparks >= content.rewards.secret.sparks,
  };
}

function validDate(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function applyEvent(content: Content, state: GameState, event: GameEvent): ApplyResult {
  const next: GameState = { ...state, quests: { ...state.quests } };
  const result: EventResult = {
    sparksGained: 0, ending: null, newEnding: false, gift: null, secretAdvanced: false,
    finished: false, questCompleted: false, unlockedQuest: null,
  };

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
      next.quests[quest.id] = { runs: state.quests[quest.id]?.runs ?? 0, secret: 0 };
      break;
    }
    case 'choose': {
      const quest = getQuest(content, state.questId);
      const scene = quest?.scenes.find(item => item.id === state.sceneId);
      if (!quest || !scene) return { ok: false, error: 'not_in_scene' };
      const choice = scene.choices.find(item => item.id === event.choiceId);
      if (!choice) return { ok: false, error: 'unknown_choice' };
      const progress = state.quests[quest.id] ?? { runs: 0, secret: 0 };
      if (!unlocked(choice, state.stats, progress.secret)) return { ok: false, error: 'choice_locked' };

      next.stats = {
        warmth: state.stats.warmth + (choice.effects.warmth ?? 0),
        time: state.stats.time + (choice.effects.time ?? 0),
        wit: state.stats.wit + (choice.effects.wit ?? 0),
      };
      // Искры за выборы начисляются только на первом прохождении квеста.
      result.sparksGained = progress.runs === 0 ? choice.sparks : 0;
      let secret = progress.secret;
      if (choice.secretStep !== undefined && choice.secretStep > secret) {
        secret = choice.secretStep;
        result.secretAdvanced = true;
      }

      const ending = quest.endings.find(item => item.id === choice.next);
      if (!ending) {
        next.sceneId = choice.next;
        next.quests[quest.id] = { runs: progress.runs, secret };
        break;
      }

      next.sceneId = null;
      next.lastEndingId = ending.id;
      next.runs = state.runs + 1;
      next.quests[quest.id] = { runs: progress.runs + 1, secret };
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
    default:
      return { ok: false, error: 'unknown_event' };
  }
  next.sparks = state.sparks + result.sparksGained;
  return { ok: true, state: next, result };
}
