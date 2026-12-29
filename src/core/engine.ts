import type {
  ApplyResult, Choice, Content, EventResult, GameEvent, GameState, RewardEligibility, Scene,
} from './types.ts';

export function currentScene(content: Content, state: GameState): Scene | null {
  return content.scenes.find(scene => scene.id === state.sceneId) ?? null;
}

function unlocked(choice: Choice, state: GameState): boolean {
  const r = choice.requires;
  return !r || (
    (r.warmth === undefined || state.stats.warmth >= r.warmth) &&
    (r.time === undefined || state.stats.time >= r.time) &&
    (r.wit === undefined || state.stats.wit >= r.wit) &&
    (r.secret === undefined || state.secret >= r.secret)
  );
}

export function availableChoices(content: Content, state: GameState): Choice[] {
  return currentScene(content, state)?.choices.filter(choice => unlocked(choice, state)) ?? [];
}

export function rewardEligibility(content: Content, state: GameState): RewardEligibility {
  return {
    basic: state.endings.length > 0,
    secret: content.endings.length > 0 && content.endings.every(e => state.endings.includes(e.id)),
  };
}

function validDate(date: string): boolean {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function applyEvent(content: Content, state: GameState, event: GameEvent): ApplyResult {
  const next = { ...state };
  const result: EventResult = {
    sparksGained: 0, ending: null, newEnding: false, gift: null, secretAdvanced: false, finished: false,
  };

  switch (event.type) {
    case 'start':
      next.sceneId = content.start;
      next.stats = { warmth: 0, time: 0, wit: 0 };
      next.secret = 0;
      break;
    case 'choose': {
      const scene = currentScene(content, state);
      if (!scene) return { ok: false, error: 'not_in_scene' };
      const choice = scene.choices.find(c => c.id === event.choiceId);
      if (!choice) return { ok: false, error: 'unknown_choice' };
      if (!unlocked(choice, state)) return { ok: false, error: 'choice_locked' };

      next.stats = {
        warmth: state.stats.warmth + (choice.effects.warmth ?? 0),
        time: state.stats.time + (choice.effects.time ?? 0),
        wit: state.stats.wit + (choice.effects.wit ?? 0),
      };
      result.sparksGained = choice.sparks;
      if (choice.secretStep !== undefined && choice.secretStep > state.secret) {
        next.secret = choice.secretStep;
        result.secretAdvanced = true;
      }
      const ending = content.endings.find(e => e.id === choice.next);
      if (!ending) {
        next.sceneId = choice.next;
        break;
      }
      next.sceneId = null;
      next.lastEndingId = ending.id;
      next.runs++;
      result.ending = ending;
      result.finished = true;
      result.sparksGained += ending.sparks;
      if (!state.endings.includes(ending.id)) {
        next.endings = [...state.endings, ending.id];
        result.newEnding = true;
        result.sparksGained += content.newEndingSparks;
      }
      break;
    }
    case 'claimDaily': {
      const { date, day } = event;
      if (!validDate(date)) return { ok: false, error: 'bad_date' };
      const gift = content.daily.find(g => g.day === day);
      if (!gift) return { ok: false, error: 'bad_day' };
      const { lastDate, streak, days } = state.daily;
      if (lastDate && date <= lastDate) return { ok: false, error: 'already_claimed' };
      // ISO dates without a time are parsed at UTC midnight, independent of local DST.
      const consecutive = lastDate && Date.parse(date) - Date.parse(lastDate) === 86_400_000;
      next.daily = { lastDate: date, streak: consecutive ? streak + 1 : 1, days: days + 1 };
      result.gift = gift;
      const steps = Math.min(next.daily.streak - 1, content.maxStreakBonusSteps);
      result.sparksGained = gift.sparks + steps * content.streakBonusSparks;
      break;
    }
    case 'referral':
      next.referrals++;
      result.sparksGained = content.referralSparks;
      break;
    default:
      return { ok: false, error: 'unknown_event' };
  }
  next.sparks += result.sparksGained;
  return { ok: true, state: next, result };
}
