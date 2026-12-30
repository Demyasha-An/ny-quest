import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import type { AuroraHit } from '../src/core/aurora.ts';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { applyEvent, createInitialState } from '../src/core/index.ts';
import type { Content, GameEvent, Move } from '../src/core/types.ts';
import type { Bootstrap, EventResponse } from '../src/adapter/types.ts';
import type { Config } from './config.ts';
import { campaign } from './config.ts';
import { devPlayer, issueSession, verifySession, verifyTelegram } from './auth.ts';
import { loadGame, register, save, transaction } from './db.ts';
import { claim, isReward, rewards, stock, testClaim, testRewards } from './rewards.ts';
import { addCodes, adminAllowed, adminPage, exportCsv } from './admin.ts';
import { serveStatic } from './static.ts';
import { createSubscriptionReader } from './rezeis.ts';

async function body(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 65536) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function limiter() {
  const buckets = new Map<string, number[]>();
  let sweep = 0;
  return (key: string, max: number, now: number) => {
    const cutoff = now - 60000;
    if (now >= sweep) {
      for (const [k, times] of buckets) if (times.at(-1)! <= cutoff) buckets.delete(k);
      sweep = now + 60000;
    }
    const times = (buckets.get(key) || []).filter(t => t > cutoff);
    if (times.length >= max) return false;
    times.push(now);
    buckets.set(key, times);
    return true;
  };
}

function clientEvent(value: unknown, today: string, day: number, defaultQuest: string, now: number): GameEvent | null {
  if (!value || typeof value !== 'object' || !('type' in value)) return null;
  if (value.type === 'tap') return { type: 'tap', date: today, now };
  if (value.type === 'auroraStart') return { type: 'auroraStart', date: today, seed: randomInt(1, 2 ** 32), now };
  if (value.type === 'auroraFinish' && 'seed' in value && typeof value.seed === 'number'
    && 'hits' in value && Array.isArray(value.hits))
    return { type: 'auroraFinish', date: today, seed: value.seed, hits: value.hits as AuroraHit[], now };
  if (value.type === 'start') {
    // Старый клиент присылает start без квеста — открываем первый.
    const questId = 'questId' in value && typeof value.questId === 'string' ? value.questId : defaultQuest;
    return { type: 'start', questId };
  }
  if (value.type === 'claimDaily') return { type: 'claimDaily', date: today, day };
  if (value.type === 'choose' && 'choiceId' in value && typeof value.choiceId === 'string')
    return { type: 'choose', choiceId: value.choiceId };
  // Дату поединка считает сервер: клиент не может продлить лимит суток.
  if (value.type === 'duel' && 'heroId' in value && typeof value.heroId === 'string')
    return { type: 'duel', heroId: value.heroId, mode: (value as { mode?: unknown }).mode === 'cup' ? 'cup' : 'duel', date: today };
  if (value.type === 'round' && 'move' in value && typeof value.move === 'string')
    return { type: 'round', move: value.move as Move };
  return null;
}

export function api(
  cfg: Config, db: DatabaseSync, content: Content, root = 'dist', clock = Date.now,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const allow = limiter();
  const isSuper = (id: string) => cfg.superusers.includes(id);
  const reader = createSubscriptionReader(cfg, request, clock);
  /** Награды выдаются только при активной подписке; тестовый аккаунт проверку не проходит. */
  const eligible = async (id: string, superuser: boolean) =>
    superuser || cfg.openAccess || !reader.enforced || (await reader.read(id)).status === 'active';
  const withSubscription = async (data: Bootstrap): Promise<Bootstrap> =>
    ({ ...data, subscription: await reader.read(data.player.id) });
  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    function json(status: number, data: unknown) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
    }
    const fail = (status: number, error: string) => json(status, { error });
    const [path = '', search] = (req.url || '').split('?', 2);
    const route = `${req.method} ${path}`;
    if (Number(req.headers['content-length']) > 65536) return fail(413, 'too_large');
    const raw = req.method === 'POST' ? await body(req) : '';
    if (raw === null) return fail(413, 'too_large');
    if (route === 'GET /api/health') return json(200, { ok: true });
    if (path === '/admin' || path.startsWith('/admin/')) {
      const params = new URLSearchParams(search);
      if (!adminAllowed(params, cfg.adminToken)) return fail(403, 'forbidden');
      if (route === 'GET /admin') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(adminPage(db, content, cfg.superusers));
        return;
      }
      if (route === 'GET /admin/export.csv') {
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="players.csv"');
        res.end(exportCsv(db, content, cfg.superusers));
        return;
      }
      if (route === 'POST /admin/codes') {
        const result = addCodes(db, content, params.get('kind'), raw);
        return result ? json(200, result) : fail(400, 'bad_codes');
      }
      return fail(404, 'not_found');
    }
    if (!path.startsWith('/api/') && req.method === 'GET') return serveStatic(root, path, res);
    let data: Record<string, unknown> = {};
    if (req.method === 'POST') {
      try {
        data = JSON.parse(raw);
      } catch { return fail(400, 'bad_json'); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'bad_json');
    }
    const now = clock();
    const { today, day, campaignActive } = campaign(cfg, now);
    const live = campaignActive || cfg.openAccess;
    const giftDay = day || 1;
    function bootstrap(id: string): Bootstrap {
      const { state, player, referralCode } = loadGame(db, id, content)!;
      const superuser = isSuper(id);
      const test = superuser || cfg.openAccess;
      const gifts = db.prepare(test
        ? 'SELECT kind,code FROM test_claims WHERE player=?'
        : 'SELECT kind,code FROM gifts WHERE player=?').all(id);
      return {
        state, player: superuser ? { ...player, superuser: true } : player, content,
        stock: stock(db, content, test),
        rewards: test ? testRewards(db, content, id, state) : rewards(db, content, id, state),
        codes: Object.fromEntries(gifts.filter(g => g.code).map(g => [String(g.kind), String(g.code)])),
        config: {
          today, day: test ? giftDay : day, campaignActive: live || superuser, testCodes: test,
          drawAt: cfg.drawAt, cabinetUrl: cfg.cabinetUrl, startDate: cfg.start,
          inviteUrl: cfg.botUsername ? `https://t.me/${cfg.botUsername}?start=ref_${referralCode}` : '',
        },
      };
    }
    if (route === 'POST /api/session') {
      if (data.dev === true && !cfg.dev) return fail(403, 'forbidden');
      const player = data.dev === true ? devPlayer(data.devId)
        : verifyTelegram(typeof data.initData === 'string' ? data.initData : '', cfg.botToken, now);
      if (!player) return fail(401, 'unauthorized');
      const initial = transaction(db, () => {
        register(db, content, player, data.ref, live);
        return bootstrap(player.id);
      });
      return json(200, { token: issueSession(player.id, cfg.secret, now), bootstrap: await withSubscription(initial) });
    }
    if (!['GET /api/bootstrap', 'GET /api/subscription', 'POST /api/event', 'POST /api/reward/claim', 'POST /api/reset'].includes(route))
      return fail(404, 'not_found');
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    const id = bearer && verifySession(bearer, cfg.secret, now);
    if (!id || (!cfg.dev && id.startsWith('dev:')) || !loadGame(db, id, content)) return fail(401, 'unauthorized');
    if (route === 'GET /api/bootstrap') return json(200, await withSubscription(bootstrap(id)));
    const superuser = isSuper(id);
    const eventRoute = route === 'POST /api/event';
    const tap = eventRoute && (data.event as { type?: string } | null)?.type === 'tap';
    if (!allow(`${tap ? 'tap' : route}:${id}`, tap ? 1100 : eventRoute ? 30 : 10, now)) return fail(429, 'rate_limited');
    if (route === 'GET /api/subscription') return json(200, await reader.read(id));
    if (route === 'POST /api/reset') {
      if (!superuser) return fail(403, 'forbidden');
      const fresh = transaction(db, () => {
        save(db, id, createInitialState(content));
        db.prepare('DELETE FROM test_claims WHERE player=?').run(id);
        return bootstrap(id);
      });
      return json(200, await withSubscription(fresh));
    }
    if (!live && !superuser) return fail(eventRoute ? 400 : 409, 'campaign_over');
    if (!eventRoute) {
      const rewardId = typeof data.reward === 'string' ? data.reward : data.kind;
      if (!isReward(content, rewardId)) return fail(400, 'bad_reward');
      const test = superuser || cfg.openAccess;
      // Баллы — только тестовый обмен тестового аккаунта, даже в открытом режиме.
      if (!superuser && content.rewards.find(reward => reward.id === rewardId)?.benefit?.type === 'points')
        return fail(403, 'forbidden');
      // Проверяем до транзакции: внешний запрос не должен держать базу заблокированной.
      if (!(await eligible(id, superuser))) return fail(403, 'subscription_required');
      const result = transaction(db, () => {
        const state = loadGame(db, id, content)!.state;
        const outcome = test ? testClaim(db, content, id, state, rewardId) : claim(db, content, id, state, rewardId);
        if ('error' in outcome) return outcome;
        save(db, id, outcome.state);
        return {
          code: outcome.code,
          stock: stock(db, content, test),
          state: outcome.state,
          rewards: test ? testRewards(db, content, id, outcome.state) : rewards(db, content, id, outcome.state),
        };
      });
      return json('error' in result ? 409 : 200, result);
    }
    const event = clientEvent(data.event, today, superuser || cfg.openAccess ? giftDay : day, content.quests[0]?.id ?? '', now);
    if (!event) return fail(400, 'unknown_event');
    const test = superuser || cfg.openAccess;
    const response = transaction(db, () => {
      const result = applyEvent(content, loadGame(db, id, content)!.state, event);
      if (!result.ok) return { error: result.error };
      save(db, id, result.state);
      return {
        state: result.state, result: result.result,
        stock: stock(db, content, test),
        rewards: test ? testRewards(db, content, id, result.state) : rewards(db, content, id, result.state),
      } satisfies EventResponse;
    });
    json('error' in response ? 400 : 200, response);
  }

  return createServer((req, res) => {
    handle(req, res).catch(() => {
      console.error('HTTP request failed');
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end('{"error":"internal"}');
    });
  });
}
