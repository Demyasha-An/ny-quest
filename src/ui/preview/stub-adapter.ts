import type { Bootstrap, GameAdapter } from '../../adapter/types.ts';
import type { EventResult } from '../../core/types.ts';
import { content } from './content.ts';

export function stubAdapter(): GameAdapter {
  const data: Bootstrap = {
    player: { id: '1', name: 'Саша' }, content, codes: {},
    config: {
      today: '2026-12-30', day: 2, drawAt: new Date(Date.now() + 153600000).toISOString(), startDate: '2026-12-30',
      cabinetUrl: 'https://example.org', inviteUrl: 'https://t.me/ny_preview_bot?start=ref_demo',
      campaignActive: true,
    },
    state: {
      contentVersion: 1, sceneId: null, stats: { warmth: 0, time: 0, wit: 0 },
      sparks: 5, endings: [], secret: 0, runs: 0, lastEndingId: null,
      daily: { lastDate: '2026-12-29', streak: 1, days: 1 }, referrals: 0,
    },
    rewards: { basic: 'locked', secret: 'locked' },
  };
  const { state, rewards } = data;
  return {
    kind: 'dev',
    async bootstrap() { return structuredClone(data); },
    async send(event) {
      const result: EventResult = {
        ending: null, finished: false, sparksGained: 0, newEnding: false, gift: null, secretAdvanced: false,
      };
      if (event.type === 'start') {
        state.sceneId = content.start;
        state.stats = { warmth: 0, time: 0, wit: 0 };
      } else if (event.type === 'claimDaily') {
        if (state.daily.lastDate === event.date) throw Error('already_claimed');
        result.gift = content.daily[event.day - 1]!;
        state.daily = { lastDate: event.date, streak: 2, days: 2 };
        result.sparksGained = result.gift.sparks + content.streakBonusSparks;
      } else if (event.type === 'choose') {
        const scene = content.scenes.find(s => s.id === state.sceneId);
        const choice = scene?.choices.find(c => c.id === event.choiceId);
        if (!choice) throw Error('unknown_choice');
        Object.assign(state.stats, choice.effects);
        result.sparksGained = choice.sparks;
        const ending = content.endings.find(e => e.id === choice.next);
        state.sceneId = ending ? null : choice.next;
        if (ending) {
          result.ending = ending;
          result.finished = true;
          result.sparksGained += ending.sparks;
          state.lastEndingId = ending.id;
          state.runs++;
          if (!state.endings.includes(ending.id)) {
            result.newEnding = true;
            result.sparksGained += content.newEndingSparks;
            state.endings.push(ending.id);
          }
          if (rewards.basic === 'locked') rewards.basic = 'available';
          if (state.endings.length === content.endings.length && rewards.secret === 'locked') rewards.secret = 'available';
        }
      }
      state.sparks += result.sparksGained;
      return structuredClone({ state, rewards, result });
    },
    async claim(kind) {
      if (rewards[kind] !== 'available') throw Error('not_eligible');
      const code = `NY-${kind.toUpperCase()}-2027`;
      rewards[kind] = 'claimed';
      data.codes = { ...data.codes, [kind]: code };
      return { code };
    },
    share(text, url) { window.alert(`${text}\n${url}`); },
    openUrl(url) { window.alert(url); },
  };
}
