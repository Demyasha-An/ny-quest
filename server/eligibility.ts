import type { Config } from './config.ts';
import { createSubscriptionReader } from './rezeis.ts';

export type Verdict = { ok: true } | { ok: false; reason: 'channel' | 'subscription' | 'unavailable' };

export function participation(cfg: Config, request: (url: string, init: RequestInit) => Promise<Response>, clock: () => number) {
  if (cfg.trainingOnly) return {
    check: async (_id: string, strict = false): Promise<Verdict> =>
      strict ? { ok: false, reason: 'unavailable' } : { ok: true },
    read: async (_id: string) => ({ status: 'disabled' } as const),
  };
  const reader = createSubscriptionReader(cfg, request, clock);
  const cache = new Map<string, { member: boolean; at: number }>();
  const unavailable = { ok: false, reason: 'unavailable' } as const;
  async function check(id: string, draw = false): Promise<Verdict> {
    if (!draw && (cfg.openAccess || (cfg.dev && (!cfg.channelId || !cfg.rezeis.key)))) return { ok: true };
    const user = cfg.dev && id === 'dev:multi' ? cfg.rezeis.previewId : id;
    if (!cfg.channelId || !cfg.botToken || !cfg.rezeis.key || !cfg.rezeis.origin
      || !/^[1-9]\d*$/.test(user) || !Number.isSafeInteger(Number(user))) return unavailable;
    if (draw) cache.delete(id);
    let hit = cache.get(id);
    if (!hit || clock() - hit.at >= 60000) {
      try {
        const params = new URLSearchParams({ chat_id: cfg.channelId, user_id: user });
        const res = await request(`https://api.telegram.org/bot${cfg.botToken}/getChatMember?${params}`, {
          method: 'GET', redirect: 'error', signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return unavailable;
        const data = await res.json();
        if (data?.ok !== true || typeof data.result?.status !== 'string') return unavailable;
        hit = { member: ['member', 'administrator', 'creator'].includes(data.result.status), at: clock() };
        cache.set(id, hit);
      } catch { return unavailable; }
    }
    if (!hit.member) return { ok: false, reason: 'channel' };
    const sub = await reader.read(id, draw);
    if (sub.status === 'disabled' || sub.status === 'unavailable') {
      cache.delete(id);
      return unavailable;
    }
    return sub.status === 'active' && !sub.trial ? { ok: true } : { ok: false, reason: 'subscription' };
  }
  return { check, read: reader.read };
}
