import type { GameEvent } from '../core/types.ts';
import { ApiError } from './http.ts';
import type { ApiClient } from './http.ts';
import type { GameAdapter } from './types.ts';

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    user?: { id: number; first_name?: string; username?: string };
    start_param?: string;
  };
  ready?: () => void;
  expand?: () => void;
  openLink?: (url: string) => void;
  openTelegramLink?: (url: string) => void;
}

export interface TelegramWindow {
  Telegram?: { WebApp?: TelegramWebApp };
  location: { hash: string };
  open?: (url: string, target?: string, features?: string) => unknown;
}

/** initData из SDK Telegram; если скрипт не загрузился — из параметров адреса. */
export function readInitData(win: TelegramWindow): string {
  const direct = win.Telegram?.WebApp?.initData ?? '';
  if (direct) return direct;
  const hash = win.location.hash.startsWith('#') ? win.location.hash.slice(1) : win.location.hash;
  return new URLSearchParams(hash).get('tgWebAppData') ?? '';
}

/** Реферальный параметр вида ref_XXXX, если игрок пришёл по приглашению. */
export function readStartRef(win: TelegramWindow): string | undefined {
  const param = win.Telegram?.WebApp?.initDataUnsafe?.start_param ?? '';
  return param.startsWith('ref_') ? param : undefined;
}

export function shareUrl(text: string, url: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

export function createTelegramAdapter(api: ApiClient, win: TelegramWindow): GameAdapter {
  const webApp = win.Telegram?.WebApp;
  webApp?.ready?.();
  webApp?.expand?.();

  return {
    kind: 'telegram',
    subscription: () => api.subscription(),
    async bootstrap() {
      // Сессия уже открыта: обновляем по токену. initData живёт 24 часа, токен — 30 суток.
      if (api.hasSession()) {
        try {
          return await api.bootstrap();
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error;
        }
      }
      const { bootstrap } = await api.session(readInitData(win), readStartRef(win));
      return bootstrap;
    },
    send(event: GameEvent) {
      return api.send(event);
    },
    leaderboard: () => api.leaderboard(),
    prizes: () => api.prizes(),
    reset() {
      return api.reset();
    },
    share(text, url) {
      const link = shareUrl(text, url);
      if (webApp?.openTelegramLink) webApp.openTelegramLink(link);
      else win.open?.(link, '_blank', 'noopener');
    },
    openUrl(url) {
      if (url.startsWith('https://t.me/') && webApp?.openTelegramLink) webApp.openTelegramLink(url);
      else if (webApp?.openLink) webApp.openLink(url);
      else win.open?.(url, '_blank', 'noopener');
    },
  };
}
