import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { applyEvent, createInitialState } from '../src/core/index.ts';
import type { Content, GameEvent } from '../src/core/types.ts';
import type { Bootstrap } from '../src/adapter/types.ts';
import type { Config } from './config.ts';
import { campaign } from './config.ts';
import { devPlayer, issueSession, verifySession, verifyTelegram } from './auth.ts';
import { confirm, loadGame, record, register, save, transaction } from './db.ts';
import { addCodes, adminAllowed, adminPage, mark, pendingPoints, pointsCsv } from './admin.ts';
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
    if (path === '/admin' || path.startsWith('/admin/')) {
      const params = new URLSearchParams(search);
      if (!adminAllowed(params, cfg.adminToken)) return fail(403, 'forbidden');
      if (route === 'GET /admin') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(adminPage(db, content, cfg.superusers));
        return;
      }
      if (route === 'GET /admin/points.csv') {
        // В кабинет переносятся баллы только тех, кто проходит проверку сейчас: открытый режим её не обходит.
        const allowed = [];
        for (const row of pendingPoints(db, cfg.superusers)) {
          const verdict = await access.check(String(row.player), true);
          if (!verdict.ok && verdict.reason === 'unavailable') return fail(503, 'unavailable');
          if (verdict.ok) allowed.push(row);
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="points.csv"');
        res.end(pointsCsv(allowed));
        return;
      }
      if (route === 'POST /admin/points/mark') {
        const result = mark(db, raw);
        return result ? json(200, result) : fail(400, 'bad_ids');
      }
      if (route === 'POST /admin/codes') {
        const result = addCodes(db, content, params.get('kind'), raw);
        return result ? json(200, result) : fail(400, 'bad_codes');
      }
      if (route === 'POST /admin/draw') {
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
    const now = clock();
    const { today, day, campaignActive } = campaign(cfg, now);
    const live = campaignActive || cfg.openAccess;
    async function bootstrap(id: string): Promise<Bootstrap> {
      const subscription = await access.read(id);
      const { state, player, referralCode } = loadGame(db, id, content)!;
      const superuser = cfg.superusers.includes(id);
      const codes = db.prepare(`SELECT kind,code FROM gifts WHERE player=?
        UNION ALL SELECT prize,code FROM prizes WHERE player=?`).all(id, id);
      const pending = db.prepare('SELECT sum(delta) n FROM points_ledger WHERE player=? AND credited=0').get(id);
      return {
        state, player: superuser ? { ...player, superuser } : player, content, subscription,
        pendingPoints: Number(pending?.n ?? 0),
        codes: Object.fromEntries(codes.map(g => [String(g.kind), String(g.code)])),
        config: {
          ...urls, today, day, campaignActive: live || superuser, openAccess: cfg.openAccess,
          drawAt: cfg.drawAt, startDate: cfg.start,
          inviteUrl: cfg.botUsername ? `https://t.me/${cfg.botUsername}?start=ref_${referralCode}` : '',
        },
      };
    }
    if (route === 'POST /api/session') {
      if (data.dev === true && !cfg.dev) return fail(403, 'forbidden');
      const player = data.dev === true ? devPlayer(data.devId)
        : verifyTelegram(typeof data.initData === 'string' ? data.initData : '', cfg.botToken, now);
      if (!player) return fail(401, 'unauthorized');
      const verdict = await access.check(player.id);
      if (!verdict.ok) return denied(verdict.reason);
      transaction(db, () => register(db, content, player, data.ref, live));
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
    if (route === 'POST /api/reset') {
      if (!superuser) return fail(403, 'forbidden');
      transaction(db, () => {
        save(db, id, createInitialState(content));
        db.prepare('DELETE FROM test_claims WHERE player=?').run(id);
        db.prepare('DELETE FROM points_ledger WHERE player=?').run(id);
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
    if (type === 'tap') {
      const row = db.prepare('SELECT host FROM referrals WHERE guest=? AND confirmed=0').get(id);
      if (row) {
        const { tapper } = loadGame(db, id, content)!.state;
        const candidate = String(row.host);
        if ((tapper.count + 1 >= content.referral.minTaps || tapper.doneDate)
          && !superuser && !cfg.superusers.includes(candidate) && (await access.check(candidate)).ok) host = candidate;
      }
    }
    const response = transaction(db, () => {
      const applied = applyEvent(content, loadGame(db, id, content)!.state, event);
      if (!applied.ok) return { error: applied.error };
      let { state, result } = applied;
      if (event.type === 'roundStart') db.prepare(`INSERT INTO attempts VALUES(?,1)
        ON CONFLICT(player) DO UPDATE SET total=total+1`).run(id);
      if (result.tapperDone) record(db, id, result.pointsGained, 'tap', today, now);
      if (host) {
        const bonus = confirm(db, content, host, id, state, now);
        if (bonus) {
          state = bonus.state;
          result.pointsGained += bonus.result.pointsGained;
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
