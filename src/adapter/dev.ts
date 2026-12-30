import { applyEvent, createInitialState, visit } from '../core/index.ts';
import type { Content } from '../core/types.ts';
import type { Bootstrap, GameAdapter } from './types.ts';
import { shareUrl } from './telegram.ts';
import { ApiError } from './http.ts';

export interface DevAdapterOptions {
  content: Content;
  today?: string;
  day?: number;
  drawAt?: string;
  startDate?: string;
  cabinetUrl?: string;
  channelUrl?: string;
  campaignActive?: boolean;
  superuser?: boolean;
  clock?: () => number;
}

export function createDevAdapter(options: DevAdapterOptions): GameAdapter {
  const { content, clock = Date.now } = options;
  const date = () => options.today ?? new Date(clock() + 10800000).toISOString().slice(0, 10);
  const startDate = options.startDate ?? date();
  const drawAt = options.drawAt ?? `${date()}T20:00:00+03:00`;
  const player = { id: 'dev', name: 'Игрок', superuser: options.superuser };
  let state = createInitialState(content);
  let days = 0;
  async function bootstrap(): Promise<Bootstrap> {
    const today = date();
    state = visit(state, today);
    const day = options.day ?? Math.max(0, 1 + (Date.parse(today) - Date.parse(startDate)) / 86400000);
    return {
      player, content, state: structuredClone(state), codes: {}, pendingPoints: state.points,
      earnedDays: days, pendingDays: days,
      subscription: { status: 'disabled' },
      config: {
        today, day, drawAt, startDate, openAccess: true, campaignActive: options.campaignActive ?? day > 0,
        cabinetUrl: options.cabinetUrl ?? 'https://cabinet.example.com', channelUrl: options.channelUrl ?? '',
        inviteUrl: 'https://t.me/example_bot?start=ref_devref000001',
      },
    };
  }
  return {
    kind: 'dev', bootstrap,
    async send(event) {
      if (event.type === 'invited' || event.type === 'referral') throw new ApiError(400, 'unknown_event');
      if (!(await bootstrap()).config.campaignActive && !options.superuser) throw new ApiError(400, 'campaign_over');
      const input = { ...event, date: date(), now: clock() };
      if (input.type === 'roundStart') input.seed = 1 + Math.floor(Math.random() * 0xffffffff);
      const applied = applyEvent(content, state, input);
      if (!applied.ok) throw new ApiError(400, applied.error);
      state = applied.state;
      days += applied.result.daysGained;
      return { state: structuredClone(state), result: applied.result };
    },
    async leaderboard() {
      const me = state.game.total ? { place: 1, name: player.name, catches: state.game.total.catches } : null;
      return { me, top: me ? [me] : [], total: Number(!!me) };
    },
    async prizes() { return { list: content.prizes, drawAt, drawn: false, mine: null }; },
    async subscription() { return { status: 'disabled' }; },
    async reset() { state = createInitialState(content); days = 0; return bootstrap(); },
    share(text, url) { if (typeof window !== 'undefined') window.open(shareUrl(text, url), '_blank', 'noopener'); },
    openUrl(url) { if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener'); },
  };
}
