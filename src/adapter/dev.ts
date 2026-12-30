import { affordable, applyEvent, createInitialState, purchase } from '../core/index.ts';
import type { Content, GameEvent, GameState } from '../core/types.ts';
import type { Bootstrap, ClaimResponse, EventResponse, GameAdapter, RewardState } from './types.ts';

export interface DevAdapterOptions {
  content: Content;
  /** Дата «сегодня» в формате YYYY-MM-DD; по умолчанию — локальная дата. */
  today?: string;
  /** День кампании 1..N; по умолчанию 1. */
  day?: number;
  drawAt?: string;
  startDate?: string;
  cabinetUrl?: string;
  campaignActive?: boolean;
  /** Показать интерфейс тестового аккаунта. */
  superuser?: boolean;
}

function localDate(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function defaultDrawAt(today: string): string {
  return `${today}T20:00:00+03:00`;
}

/** Локальная проверка без сервера: состояние в памяти, награды — заглушки. */
export function createDevAdapter(options: DevAdapterOptions): GameAdapter {
  const { content } = options;
  const today = options.today ?? localDate(new Date());
  const startDate = options.startDate ?? today;
  const dayNumber = 1 + (Date.parse(today) - Date.parse(startDate)) / 86400000;
  const day = options.day ?? (dayNumber >= 1 ? dayNumber : 0);
  const drawAt = options.drawAt ?? defaultDrawAt(today);
  const cabinetUrl = options.cabinetUrl ?? 'https://cabinet.example.com';
  const campaignActive = options.campaignActive ?? dayNumber >= 1;

  let state: GameState = createInitialState(content);
  const codes: Record<string, string> = {};
  const claimed = new Set<string>();
  const stock = () => Object.fromEntries(content.rewards.flatMap(r => r.limit
    ? [[r.id, { limit: r.limit, left: r.limit - Number(claimed.has(r.id)), test: true }]] : []));

  function rewards(): Record<string, RewardState> {
    const can = new Set(affordable(content, state));
    return Object.fromEntries(content.rewards.map(reward => [
      reward.id,
      claimed.has(reward.id) ? 'claimed' : can.has(reward.id) && (reward.benefit?.type !== 'points' || options.superuser) ? 'available' : 'locked',
    ]));
  }

  function bootstrap(): Bootstrap {
    return {
      player: { id: 'dev', name: 'Гость', ...(options.superuser ? { superuser: true } : {}) },
      content,
      stock: stock(),
      state,
      rewards: rewards(),
      ...(Object.keys(codes).length ? { codes: { ...codes } } : {}),
      config: { today, day, drawAt, startDate, cabinetUrl, inviteUrl: 'https://t.me/example_bot?start=ref_devref01', campaignActive },
    };
  }

  return {
    kind: 'dev',
    async bootstrap() {
      return bootstrap();
    },
    async send(event: GameEvent): Promise<EventResponse> {
      const applied = applyEvent(content, state, event);
      if (!applied.ok) throw new Error(applied.error);
      state = applied.state;
      return { state, result: applied.result, rewards: rewards() };
    },
    async claim(rewardId: string): Promise<ClaimResponse> {
      const status = rewards()[rewardId];
      if (status === undefined) throw new Error('unknown_reward');
      if (status === 'locked') throw new Error('not_enough_sparks');
      if (status === 'claimed') throw new Error('already_claimed');
      const bought = purchase(content, state, rewardId);
      if (!bought.ok) throw new Error(bought.error);
      state = bought.state;
      claimed.add(rewardId);
      const code = bought.reward.benefit?.type === 'points' ? '' : `DEV-${rewardId.toUpperCase()}-0001`;
      if (code) codes[rewardId] = code;
      return { code, state, rewards: rewards(), stock: stock() };
    },
    async reset() {
      state = createInitialState(content);
      claimed.clear();
      for (const id of Object.keys(codes)) delete codes[id];
      return bootstrap();
    },
    share(text, url) {
      if (typeof window !== 'undefined') window.open(shareLink(text, url), '_blank', 'noopener');
    },
    openUrl(url) {
      if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
    },
  };
}

function shareLink(text: string, url: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}
