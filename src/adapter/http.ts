import type { GameEvent } from '../core/types.ts';
import type { Bootstrap, ClaimResponse, EventResponse, Subscription } from './types.ts';

export interface ApiClient {
  subscription(): Promise<Subscription>;
  session(initData: string, ref?: string): Promise<{ token: string; bootstrap: Bootstrap }>;
  /** Локальная проверка без Telegram: сервер должен быть запущен с DEV_MODE=1. */
  sessionDev(devId: string): Promise<{ token: string; bootstrap: Bootstrap }>;
  /** true, если сессия уже открыта и запросы пойдут с токеном. */
  hasSession(): boolean;
  bootstrap(): Promise<Bootstrap>;
  send(event: GameEvent): Promise<EventResponse>;
  /** Покупка награды: списывает цену и выдаёт промокод. */
  claim(rewardId: string): Promise<ClaimResponse>;
  /** Сброс прогресса; сервер отвечает 403, если аккаунт не тестовый. */
  reset(): Promise<Bootstrap>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  /** Базовый адрес API; пустая строка — тот же origin. */
  baseUrl?: string;
  fetch?: FetchLike;
}

function errorCode(data: unknown, status: number): string {
  if (typeof data === 'object' && data !== null && 'error' in data) {
    const value = (data as { error: unknown }).error;
    if (typeof value === 'string' && value) return value;
  }
  return `http_${status}`;
}

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const base = (options.baseUrl ?? '').replace(/\/+$/, '');
  const doFetch: FetchLike = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  let token: string | null = null;

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);

    let response: Response;
    try {
      response = await doFetch(base + path, init);
    } catch {
      throw new ApiError(0, 'network');
    }

    const text = await response.text();
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!response.ok) throw new ApiError(response.status, errorCode(data, response.status));
    return data as T;
  }

  return {
    async session(initData, ref) {
      const result = await request<{ token: string; bootstrap: Bootstrap }>('POST', '/api/session', {
        initData,
        ...(ref ? { ref } : {}),
      });
      token = result.token;
      return result;
    },
    async sessionDev(devId) {
      const result = await request<{ token: string; bootstrap: Bootstrap }>('POST', '/api/session', { dev: true, devId });
      token = result.token;
      return result;
    },
    hasSession() {
      return token !== null;
    },
    subscription: () => request<Subscription>('GET', '/api/subscription'),
    bootstrap() {
      return request<Bootstrap>('GET', '/api/bootstrap');
    },
    send(event) {
      return request<EventResponse>('POST', '/api/event', { event });
    },
    claim(rewardId) {
      return request<ClaimResponse>('POST', '/api/reward/claim', { reward: rewardId });
    },
    reset() {
      return request<Bootstrap>('POST', '/api/reset', {});
    },
  };
}
