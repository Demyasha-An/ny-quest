import { applyEvent, createInitialState, rewardEligibility } from '../core/index.ts';
import type { Content, GameEvent, GameState } from '../core/types.ts';
import type { Bootstrap, EventResponse, GameAdapter, RewardKind, RewardState } from './types.ts';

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
  const codes: Partial<Record<RewardKind, string>> = {};
  const claimed = new Set<RewardKind>();

  function rewards(): Record<RewardKind, RewardState> {
    const eligibility = rewardEligibility(content, state);
    const status = (kind: RewardKind, eligible: boolean): RewardState =>
      claimed.has(kind) ? 'claimed' : eligible ? 'available' : 'locked';
    return { basic: status('basic', eligibility.basic), secret: status('secret', eligibility.secret) };
  }

  function bootstrap(): Bootstrap {
    return {
      player: { id: 'dev', name: 'Гость', ...(options.superuser ? { superuser: true } : {}) },
      content,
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
    async claim(kind: RewardKind) {
      const status = rewards()[kind];
      if (status === 'locked') throw new Error('not_eligible');
      if (status === 'claimed') throw new Error('already_claimed');
      claimed.add(kind);
      const code = `DEV-${kind.toUpperCase()}-0001`;
      codes[kind] = code;
      return { code };
    },
    async reset() {
      state = createInitialState(content);
      claimed.clear();
      for (const kind of Object.keys(codes) as RewardKind[]) delete codes[kind];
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
