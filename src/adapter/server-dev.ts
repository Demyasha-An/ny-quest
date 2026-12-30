import { ApiError } from './http.ts';
import type { ApiClient } from './http.ts';
import { shareUrl } from './telegram.ts';
import type { GameAdapter } from './types.ts';

/**
 * Проверка полного пути через настоящий сервер без Telegram.
 * Работает только при DEV_MODE=1 на сервере.
 */
export function createServerDevAdapter(api: ApiClient, devId: string): GameAdapter {
  return {
    kind: 'dev',
    subscription: () => api.subscription(),
    async bootstrap() {
      if (api.hasSession()) {
        try {
          return await api.bootstrap();
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error;
        }
      }
      const { bootstrap } = await api.sessionDev(devId);
      return bootstrap;
    },
    send(event) {
      return api.send(event);
    },
    leaderboard: () => api.leaderboard(),
    prizes: () => api.prizes(),
    reset() {
      return api.reset();
    },
    share(text, url) {
      window.open(shareUrl(text, url), '_blank', 'noopener');
    },
    openUrl(url) {
      window.open(url, '_blank', 'noopener');
    },
  };
}
