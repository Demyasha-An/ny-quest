import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { applyEvent, createInitialState, visit } from '../src/core/index.ts';
import type { Content, GameEvent } from '../src/core/types.ts';
import type { Bootstrap } from '../src/adapter/types.ts';
import type { Config } from './config.ts';
import { campaign } from './config.ts';
import { devPlayer, issueSession, verifySession, verifyTelegram } from './auth.ts';
import { confirm, loadGame, recordDays, register, resetForCampaign, save, transaction } from './db.ts';
import {
  addCodes, adminAllowed, adminPage, daysCsv, markDays, markPoints, pendingDays, pendingPoints, pointsCsv,
} from './admin.ts';
import type { LedgerRow } from './admin.ts';
import { draw, drawn, leaderboard } from './ranking.ts';
import { serveStatic } from './static.ts';
import { participation } from './eligibility.ts';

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

function clientEvent(value: unknown, date: string, now: number): GameEvent | null {
  if (!value || typeof value !== 'object') return null;
  const { type, seed, time, x, y } = value as Record<string, unknown>;
  if (type === 'tap') return { type, date, now };
  if (type === 'roundStart') return { type, date, now, seed: randomInt(1, 2 ** 32) };
  if (typeof seed !== 'number') return null;
  if (type === 'roundFinish') return { type, date, now, seed };
  if (type === 'throw' && typeof time === 'number' && typeof x === 'number' && typeof y === 'number')
    return { type, date, now, seed, time, x, y };
  return null;
}

export function api(
  cfg: Config, db: DatabaseSync, content: Content, root = 'dist', clock = Date.now,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
) {
  const allow = limiter();
  const access = participation(cfg, request, clock);
  const urls = { channelUrl: cfg.channelUrl, cabinetUrl: cfg.cabinetUrl };
  const drawAt = Date.parse(cfg.drawAt);

  /**
   * Сброс игровых полей делается один раз и только при настоящем переходе из
   * предстарта в кампанию. База, впервые увиденная уже в кампании, не трогается.
   */
  function advancePhase(active: boolean, closed: boolean, now: number) {
    const seen = db.prepare("SELECT value FROM kv WHERE key='phase'").get();
    if (!seen) {
      db.prepare("INSERT OR REPLACE INTO kv(key,value) VALUES('phase',?)").run(active ? 'campaign' : 'prestart');
      return;
    }
    if (seen.value !== 'prestart' || !active) return;
    transaction(db, () => {
      if (db.prepare("SELECT value FROM kv WHERE key='phase'").get()?.value !== 'prestart') return;
      // После розыгрыша переписывать результаты нельзя: переход не считается настоящим.
      if (!closed) resetForCampaign(db, content, now);
      db.prepare("UPDATE kv SET value='campaign' WHERE key='phase'").run();
    });
  }

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    function json(status: number, data: unknown) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(data));
    }
    const fail = (status: number, error: string) => json(status, { error });
    const denied = (reason: string) => json(403, { error: 'not_eligible', reason, ...urls });
    const [path = '', search] = (req.url || '').split('?', 2);
    const route = `${req.method} ${path}`;
    if (Number(req.headers['content-length']) > 65536) return fail(413, 'too_large');
    const raw = req.method === 'POST' ? await body(req) : '';
    if (raw === null) return fail(413, 'too_large');
    if (route === 'GET /api/health') return json(200, { ok: true });
    const now = clock();
    const { today, day, campaignActive } = campaign(cfg, now);
    const closed = now >= drawAt;
    advancePhase(campaignActive, closed, now);
    /** В выгрузку попадают только те, кто проходит проверку прямо сейчас; OPEN_ACCESS не помогает. */
    async function fresh(rows: LedgerRow[]) {
      const allowed: LedgerRow[] = [];
      for (const row of rows) {
        const verdict = await access.check(String(row.player), true);
        if (!verdict.ok && verdict.reason === 'unavailable') return null;
        if (verdict.ok) allowed.push(row);
      }
      return allowed;
    }
    function csv(name: string, text: string) {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.end(text);
    }
    if (path === '/admin' || path.startsWith('/admin/')) {
      const params = new URLSearchParams(search);
      if (!adminAllowed(params, cfg.adminToken)) return fail(403, 'forbidden');
      if (cfg.trainingOnly && route !== 'GET /admin') return fail(409, 'training_only');
      if (route === 'GET /admin') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(adminPage(db, content, cfg.superusers));
        return;
      }
      if (route === 'GET /admin/points.csv') {
        const rows = await fresh(pendingPoints(db, cfg.superusers));
        return rows ? csv('points.csv', pointsCsv(rows)) : fail(503, 'unavailable');
      }
      if (route === 'GET /admin/days.csv') {
        const rows = await fresh(pendingDays(db, cfg.superusers));
        return rows ? csv('days.csv', daysCsv(rows)) : fail(503, 'unavailable');
      }
      if (route === 'POST /admin/points/mark') {
        const result = markPoints(db, raw);
        return result ? json(200, result) : fail(400, 'bad_ids');
      }
      if (route === 'POST /admin/days/mark') {
        const result = markDays(db, raw);
        return result ? json(200, result) : fail(400, 'bad_ids');
      }
      if (route === 'POST /admin/codes') {
        const result = addCodes(db, content, params.get('kind'), raw);
        return result ? json(200, result) : fail(400, 'bad_codes');
      }
      if (route === 'POST /admin/draw') {
        if (!closed) return fail(409, 'draw_not_due');
        const result = await draw(db, content, cfg.superusers, id => access.check(id, true));
        return json('error' in result ? result.error === 'unavailable' ? 503 : 409 : 200, result);
      }
      return fail(404, 'not_found');
    }
    if (!path.startsWith('/api/') && req.method === 'GET') return serveStatic(root, path, res);
    let data: Record<string, unknown> = {};
    if (req.method === 'POST') {
      try { data = JSON.parse(raw); } catch { return fail(400, 'bad_json'); }
      if (!data || typeof data !== 'object' || Array.isArray(data)) return fail(400, 'bad_json');
    }
    const live = campaignActive || cfg.openAccess;
    async function bootstrap(id: string): Promise<Bootstrap> {
      const subscription = await access.read(id);
      const superuser = cfg.superusers.includes(id);
      // Серия дней обновляется на актуальном состоянии внутри синхронной транзакции после await.
      return transaction(db, () => {
        const loaded = loadGame(db, id, content)!;
        const state = closed ? loaded.state : visit(loaded.state, today);
        if (state !== loaded.state) save(db, id, state);
        const codes = db.prepare(`SELECT kind,code FROM gifts WHERE player=?
          UNION ALL SELECT prize,code FROM prizes WHERE player=?`).all(id, id);
        const pending = db.prepare('SELECT sum(delta) n FROM points_ledger WHERE player=? AND credited=0').get(id);
        const days = db.prepare(`SELECT coalesce(sum(days),0) earned,
          coalesce(sum(days) FILTER(WHERE credited=0),0) pending FROM days_ledger WHERE player=?`).get(id)!;
        return {
          state, player: superuser ? { ...loaded.player, superuser } : loaded.player, content, subscription,
          pendingPoints: Number(pending?.n ?? 0),
          pendingDays: Number(days.pending), earnedDays: Number(days.earned),
          codes: Object.fromEntries(codes.map(g => [String(g.kind), String(g.code)])),
          config: {
            ...urls, today, day, campaignActive: !closed && (live || superuser), openAccess: cfg.openAccess,
            drawAt: cfg.drawAt, startDate: cfg.start, trainingOnly: cfg.trainingOnly,
            inviteUrl: !cfg.trainingOnly && cfg.botUsername ? `https://t.me/${cfg.botUsername}?start=ref_${loaded.referralCode}` : '',
          },
        };
      });
    }
    if (route === 'POST /api/session') {
      if (data.dev === true && !cfg.dev) return fail(403, 'forbidden');
      const player = data.dev === true ? devPlayer(data.devId)
        : verifyTelegram(typeof data.initData === 'string' ? data.initData : '', cfg.botToken, now);
      if (!player) return fail(401, 'unauthorized');
      const verdict = await access.check(player.id);
      if (!verdict.ok) return denied(verdict.reason);
      transaction(db, () => register(db, content, player, data.ref, live, !cfg.trainingOnly));
      return json(200, { token: issueSession(player.id, cfg.secret, now), bootstrap: await bootstrap(player.id) });
    }
    if (!['GET /api/bootstrap', 'GET /api/subscription', 'GET /api/leaderboard', 'GET /api/prizes',
      'POST /api/event', 'POST /api/reset'].includes(route)) return fail(404, 'not_found');
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
    const id = bearer && verifySession(bearer, cfg.secret, now);
    if (!id || (!cfg.dev && id.startsWith('dev:')) || !loadGame(db, id, content)) return fail(401, 'unauthorized');
    if (route === 'GET /api/subscription') return json(200, await access.read(id));
    const verdict = await access.check(id);
    if (!verdict.ok) return denied(verdict.reason);
    if (route === 'GET /api/bootstrap') return json(200, await bootstrap(id));
    if (route === 'GET /api/leaderboard') return json(200, leaderboard(db, cfg.superusers, id));
    if (route === 'GET /api/prizes') {
      const mine = db.prepare('SELECT place,prize AS prizeId,code FROM prizes WHERE player=?').get(id) ?? null;
      return json(200, { list: content.prizes, drawAt: cfg.drawAt, drawn: drawn(db), mine });
    }
    const superuser = cfg.superusers.includes(id);
    // После розыгрыша игра закрыта для всех, включая тестовые аккаунты.
    if (closed) return fail(409, 'draw_closed');
    if (route === 'POST /api/reset') {
      if (!superuser) return fail(403, 'forbidden');
      transaction(db, () => {
        save(db, id, createInitialState(content));
        db.prepare('DELETE FROM test_claims WHERE player=?').run(id);
        db.prepare('DELETE FROM points_ledger WHERE player=?').run(id);
        db.prepare('DELETE FROM days_ledger WHERE player=?').run(id);
        db.prepare('DELETE FROM attempts WHERE player=?').run(id);
      });
      return json(200, await bootstrap(id));
    }
    if (!live && !superuser) return fail(400, 'campaign_over');
    const event = clientEvent(data.event ?? data, today, now);
    if (!event) return fail(400, 'unknown_event');
    const type = event.type === 'tap' || event.type === 'throw' ? event.type : 'round';
    const limit = type === 'tap' ? 1100 : type === 'throw' ? 200 : 30;
    if (!allow(`${type}:${id}`, limit, now)) return fail(429, 'rate_limited');
    let host: string | undefined;
    /** Настоящий игрок: кампания идёт, розыгрыш не наступил, аккаунт не тестовый. */
    const real = campaignActive && !closed && !superuser && !id.startsWith('dev:');
    const tester = (who: string) => who.startsWith('dev:') || cfg.superusers.includes(who);
    if (type === 'tap' && real) {
      const row = db.prepare('SELECT host FROM referrals WHERE guest=? AND confirmed=0').get(id);
      if (row) {
        const { tapper } = loadGame(db, id, content)!.state;
        const candidate = String(row.host);
        // Друг засчитывается по реальным нажатиям (ускоренный count не считается)
        // и только при строгой проверке обеих сторон: OPEN_ACCESS здесь не помогает.
        if (tapper.realTaps + 1 >= content.referral.minTaps && !tester(candidate)
          && (await access.check(id, true)).ok && (await access.check(candidate, true)).ok) host = candidate;
      }
    }
    const response = transaction(db, () => {
      // Проверка участия могла пересечь полночь или момент закрытия турнира.
      const current = clock();
      if (current >= drawAt || campaign(cfg, current).today !== today) return { error: 'campaign_over' };
      const applied = applyEvent(content, loadGame(db, id, content)!.state, event);
      if (!applied.ok) return { error: applied.error };
      let { state, result } = applied;
      if (event.type === 'roundStart') db.prepare(`INSERT INTO attempts VALUES(?,1)
        ON CONFLICT(player) DO UPDATE SET total=total+1`).run(id);
      if (cfg.trainingOnly) result.daysGained = 0;
      if (result.tapperDone && real) recordDays(db, id, result.daysGained, today, now);
      if (host) {
        const bonus = confirm(db, content, host, id, state, now);
        if (bonus) {
          state = bonus.state;
          result.ratingGained += bonus.result.ratingGained;
        }
      }
      save(db, id, state);
      return { state, result };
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
