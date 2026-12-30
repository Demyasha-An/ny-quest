import type { Subscription } from '../src/adapter/types.ts';
import type { Config } from './config.ts';

type Request = (url: string, init: RequestInit) => Promise<Response>;

function timestamp(value: unknown): number | null {
  if (value === null) return null;
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new Error('Invalid date');
  return Date.parse(value);
}

async function lookup(origin: string, key: string, telegramId: string, request: Request, clock: () => number): Promise<Subscription> {
  const response = await request(`${origin}/api/internal/user/subscription?telegramId=${telegramId}`, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4500),
    headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
  });
  if (response.status === 404 || response.status === 204) return { status: 'missing' };
  if (!response.ok) return { status: 'unavailable' };
  // Nest может вернуть пустое тело для null.
  const text = await response.text();
  const info: unknown = text.trim() ? JSON.parse(text) : null;
  if (info === null) return { status: 'missing' };
  if (typeof info !== 'object' || !('status' in info) || typeof info.status !== 'string'
    || !('expiresAt' in info) || !('isTrial' in info) || typeof info.isTrial !== 'boolean') return { status: 'unavailable' };
  const start = timestamp('startedAt' in info ? info.startedAt : null);
  const end = timestamp(info.expiresAt);
  const now = clock();
  const active = (info.status === 'ACTIVE' || info.status === 'LIMITED')
    && (start === null || start <= now) && (end === null || now < end);
  // Возвращаем только разрешённые поля, никогда не отдаём configUrl и токены.
  return { status: active && !info.isTrial ? 'active' : 'inactive', trial: info.isTrial, expiresAt: end === null ? null : new Date(end).toISOString() };
}

/** Никаких запросов по произвольному devId: локальная привязка задаётся только на сервере. */
export async function subscription(cfg: Config, player: string, request: Request = fetch, clock = Date.now): Promise<Subscription> {
  const { origin, key, previewId } = cfg.rezeis;
  const telegramId = cfg.dev && player === 'dev:multi' ? previewId : player;
  if (!origin || !key || !/^[1-9]\d{0,15}$/.test(telegramId) || !Number.isSafeInteger(Number(telegramId)))
    return { status: 'disabled' };

  try {
    return await lookup(origin, key, telegramId, request, clock);
  } catch {
    // В сообщении об ошибке могут быть заголовки и персональные данные.
    return { status: 'unavailable' };
  }
}

/**
 * Проверка подписки для выдачи наград. В бою требование включено всегда: без ключа
 * панели награды не выдаются. В локальном режиме без ключа проверка отключена.
 */
export function createSubscriptionReader(cfg: Config, request: Request = fetch, now: () => number = Date.now) {
  const cache = new Map<string, { at: number; info: Subscription }>();
  const enforced = !cfg.dev || Boolean(cfg.rezeis.origin && cfg.rezeis.key);
  return {
    enforced,
    async read(player: string, fresh = false): Promise<Subscription> {
      if (fresh) cache.delete(player);
      const hit = cache.get(player);
      if (hit && now() - hit.at < 60_000 && (hit.info.status !== 'active'
        || hit.info.expiresAt === null || Date.parse(hit.info.expiresAt) > now())) return hit.info;
      const info = await subscription(cfg, player, request, now);
      // Сбой не кэшируем: следующая попытка повторит проверку.
      if (info.status !== 'unavailable' && info.status !== 'disabled') cache.set(player, { at: now(), info });
      return info;
    },
  };
}
