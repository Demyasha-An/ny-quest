import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { api } from '../../server/api.ts';
import { config } from '../../server/config.ts';
import { loadContent } from '../../server/content.ts';
import { openDb, register, save, loadGame } from '../../server/db.ts';
import { issueSession } from '../../server/auth.ts';
import { targetsFor } from '../../src/core/targets.ts';

async function setup(t: TestContext, env: NodeJS.ProcessEnv = {}) {
  const cfg = config({
    BOT_TOKEN: 'bot', SESSION_SECRET: 'secret', PUBLIC_URL: 'https://game.example',
    CABINET_URL: 'https://cab.example', ADMIN_TOKEN: 'admin', SUPERUSER_IDS: '99',
    CHANNEL_ID: 'channel', REZEIS_API_KEY: 'key', REZEIS_ORIGIN: 'https://panel.example', ...env,
  });
  let now = Date.parse('2027-01-01T10:00:00Z');
  const content = loadContent();
  const db = openDb(':memory:');
  const left = new Set<string>();
  const trial = new Set<string>();
  const offline = new Set<string>();
  const server = api(cfg, db, content, '', () => now, async url => {
    const u = new URL(url);
    const id = (u.searchParams.get('user_id') ?? u.searchParams.get('telegramId'))!;
    if (offline.has(id)) throw new Error('offline');
    if (u.hostname === 'api.telegram.org') {
      assert.equal(u.searchParams.get('chat_id'), '@channel');
      return Response.json({ ok: true, result: { status: left.has(id) ? 'left' : 'member' } });
    }
    return Response.json({ status: 'ACTIVE', isTrial: trial.has(id), expiresAt: null });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); db.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  async function call(path: string, data?: unknown, id?: string, status = 200) {
    const res = await fetch(base + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers: id ? { Authorization: `Bearer ${issueSession(id, cfg.secret, now)}` } : {},
      body: typeof data === 'string' ? data : JSON.stringify(data),
    });
    const text = await res.text();
    assert.equal(res.status, status, `${path}: ${text.slice(0, 100)}`);
    return res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text;
  }
  function login(id: string, ref?: string, status = 200) {
    const auth_date = String(Math.floor(now / 1000));
    const user = JSON.stringify({ id: Number(id), first_name: `p${id}` });
    const key = createHmac('sha256', 'WebAppData').update(cfg.botToken).digest();
    const hash = createHmac('sha256', key).update(`auth_date=${auth_date}\nuser=${user}`).digest('hex');
    return call('/api/session', { initData: new URLSearchParams({ auth_date, user, hash }).toString(), ref }, undefined, status);
  }
  function seed(id: string, catches?: number, at = now) {
    register(db, content, { id, name: `p${id}` }, null, true);
    const { state } = loadGame(db, id, content)!;
    if (catches !== undefined) state.game.best = { catches, at };
    save(db, id, state);
  }
  const event = (id: string, event: unknown, status = 200) => call('/api/event', { event }, id, status);
  return { db, content, login, seed, event, call, left, trial, offline, tick(ms: number) { now += ms; } };
}

test('session + stale bearer fail closed, eligibility expires and failures are retried', async t => {
  const { left, login, trial, offline, event, tick, call } = await setup(t);
  left.add('1');
  assert.deepEqual(await login('1', undefined, 403), {
    error: 'not_eligible', reason: 'channel', channelUrl: 'https://t.me/channel', cabinetUrl: 'https://cab.example',
  });
  await event('1', { type: 'tap' }, 401);
  await call('/api/event', { type: 'tap' }, undefined, 401);
  left.clear();
  tick(60000);
  trial.add('1');
  assert.equal((await login('1', undefined, 403)).reason, 'subscription');
  trial.clear();
  tick(60000);
  offline.add('1');
  assert.equal((await login('1', undefined, 403)).reason, 'unavailable');
  offline.clear();
  assert.ok((await login('1')).token);
  left.add('1');
  await event('1', { type: 'tap' });
  tick(60000);
  assert.equal((await event('1', { type: 'tap' }, 403)).reason, 'channel');
});

test('production without channel configuration never admits users', async t => {
  const { login } = await setup(t, { CHANNEL_ID: '' });
  assert.equal((await login('1', undefined, 403)).reason, 'unavailable');
});

test('server rejects a smoking chimney without consuming a gift or cooldown', async t => {
  const { event, login, content: { game }, tick } = await setup(t);
  await login('1');
  const { seed } = (await event('1', { type: 'roundStart' })).state.game.round;
  let time = 0;
  while (time < game.duration && targetsFor(seed, time, game.duration)[0]!.open) time += 0.25;
  const target = targetsFor(seed, time, game.duration)[0]!;
  assert.ok(time < game.duration && !target.open);
  tick(time * 1000);
  const shot = { type: 'throw', time, seed, x: target.x, y: target.y };
  assert.equal((await event('1', shot, 400)).error, 'CHIMNEY_HOT');
  const miss = await event('1', { ...shot, y: 0 });
  assert.equal(miss.result.game.giftsLeft, game.gifts - 1);
  assert.equal(miss.result.game.catches, 0);
});

test('server counts deliveries to chimney zero, misses, elapsed time, cooldown, gifts and attempts', async t => {
  const { event, login, content: { game }, tick } = await setup(t);
  await login('1');
  const start = () => event('1', { type: 'roundStart', seed: -1, now: 0 });
  const { seed } = (await start()).state.game.round;
  assert.ok(seed > 0);
  let time = 0;
  while (time < game.duration && (!targetsFor(seed, time, game.duration)[0]!.open ||
    !targetsFor(seed, time + game.flightMs / 1000, game.duration)[0]!.open)) time += 0.25;
  const target = targetsFor(seed, time + game.flightMs / 1000, game.duration)[0]!;
  assert.ok(target.open);
  tick(time * 1000);
  const shot = { type: 'throw', time, seed, x: target.x, y: target.y };
  assert.equal((await event('1', { ...shot, time: time + 4 }, 400)).error, 'bad_throw');
  const delivery = await event('1', shot);
  assert.equal(delivery.result.game.chimneyId, 0);
  assert.equal(delivery.state.game.round.catches, 1);
  assert.equal((await event('1', shot, 400)).error, 'rate_limited');
  const finish = { type: 'roundFinish', seed, catches: 100 };
  assert.equal((await event('1', finish, 400)).error, 'bad_round');
  for (let i = 1; i <= game.gifts; i++) {
    tick(game.cooldownMs);
    const res = await event('1', { ...shot, time: time + game.cooldownMs * i / 1000, y: 0 }, i === game.gifts ? 400 : 200);
    if (i === game.gifts) assert.equal(res.error, 'no_gifts');
    else {
      assert.equal(res.result.game.hit, false);
      assert.equal(res.result.game.chimneyId, null);
      assert.equal(res.state.game.round.catches, 1);
      assert.equal(res.result.game.giftsLeft, game.gifts - i - 1);
    }
  }
  assert.equal((await event('1', finish)).state.game.best.catches, 1);
  await start();
  await start();
  assert.equal((await event('1', { type: 'roundStart' }, 400)).error, 'daily_limit');
});

test('daily ledger is unique, CSV and marking are idempotent, old real codes survive', async t => {
  const { content, db, login, call, event, tick } = await setup(t);
  content.tapper.goal = 1;
  await login('1');
  db.exec(`INSERT INTO codes VALUES('REAL','old'); INSERT INTO gifts VALUES('1','old','REAL');
    INSERT INTO test_claims VALUES('1','test','FAKE')`);
  for (const type of ['invited', 'referral']) assert.equal((await event('1', { type }, 400)).error, 'unknown_event');
  await event('1', { type: 'tap', date: '2099-12-01' });
  tick(100);
  assert.equal((await event('1', { type: 'tap' }, 400)).error, 'already_claimed');
  const bootstrap = () => call('/api/bootstrap', undefined, '1');
  assert.equal((await bootstrap()).pendingPoints, content.tapper.points);
  assert.deepEqual((await bootstrap()).codes, { old: 'REAL' });
  const csv = () => call('/admin/points.csv?token=admin');
  assert.equal(await csv(), `id,telegramId,delta,reason,createdAt\r\n1,1,${content.tapper.points},tap,2027-01-01T10:00:00.000Z\r\n`);
  const mark = () => call('/admin/points/mark?token=admin', { ids: [1, 1] });
  assert.equal((await mark()).marked, 1);
  assert.equal((await mark()).marked, 0);
  assert.equal((await bootstrap()).pendingPoints, 0);
  assert.equal((await csv()).trim().split('\n').length, 1);
  tick(86400000);
  await event('1', { type: 'tap' });
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 2);
});

test('points reach the cabinet only for players who pass the check now, even in open access', async t => {
  const { content, db, login, call, event, left, offline } = await setup(t, { OPEN_ACCESS: '1' });
  content.tapper.goal = 1;
  await login('1');
  await login('2');
  await event('1', { type: 'tap' });
  await event('2', { type: 'tap' });
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 2);
  left.add('2');
  assert.equal(await call('/admin/points.csv?token=admin'),
    `id,telegramId,delta,reason,createdAt\r\n1,1,${content.tapper.points},tap,2027-01-01T10:00:00.000Z\r\n`);
  offline.add('1');
  await call('/admin/points.csv?token=admin', undefined, undefined, 503);
});

test('pre-start referral waits for taps and paid inviter; unique confirmation, no self, capped friends', async t => {
  const { content, db, login, event, tick, trial } = await setup(t, { CAMPAIGN_START: '2027-01-02' });
  content.referral.minTaps = 2;
  content.referral.maxFriends = 1;
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  await login('1', ref);
  await login('4');
  db.prepare('INSERT INTO chats(id,chat,pending,enabled) VALUES(?,?,?,1)').run('4', '4', ref);
  await login('4', ref);
  assert.equal(db.prepare("SELECT * FROM referrals WHERE guest='4'").get(), undefined);
  await login('2', ref);
  tick(86400000);
  await login('2');
  const tap = (id: string) => { tick(100); return event(id, { type: 'tap' }); };
  assert.equal((await tap('2')).state.points, 0);
  trial.add('2');
  tick(60000);
  assert.equal((await event('2', { type: 'tap' }, 403)).reason, 'subscription');
  assert.equal(loadGame(db, '2', content)!.state.tapper.count, 1);
  trial.clear();
  tick(60000);
  trial.add('1');
  assert.equal((await tap('2')).state.points, 0);
  trial.clear();
  tick(60000);
  assert.equal((await tap('2')).state.points, content.referral.invited);
  await login('2', ref);
  await tap('2');
  await login('3', ref);
  await tap('3');
  assert.equal((await tap('3')).state.points, 0);
  assert.equal(loadGame(db, '1', content)!.state.points, content.referral.inviter);
  assert.equal(db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 2);
  assert.equal(db.prepare('SELECT * FROM referrals WHERE guest=host').get(), undefined);
});

test('ranking and atomic draw: ties, zero score, top 20, fresh checks despite OPEN_ACCESS, shortages and replay', async t => {
  const { seed, content, db, login, call, trial, left, offline, event } = await setup(t, { OPEN_ACCESS: '1' });
  for (let i = 1; i <= 21; i++) seed(String(i), 5, 100 - i);
  seed('22', 0);
  seed('23');
  seed('99', 15);
  seed('dev:one', 19);
  trial.add('21');
  left.add('20');
  await login('20');
  await event('20', { type: 'tap' });
  const board = await call('/api/leaderboard', undefined, '22');
  assert.equal(board.total, 22);
  assert.equal(board.top.length, 20);
  assert.equal(board.top[0].name, 'p21');
  assert.deepEqual(board.me, { place: 22, catches: 0, name: 'p22' });
  const draw = (status = 200) => call('/admin/draw?token=admin', '', undefined, status);
  await call('/admin/draw', '', undefined, 403);
  offline.add('19');
  assert.equal((await draw(503)).error, 'unavailable');
  offline.clear();
  assert.equal((await draw(409)).missing.length, content.prizes.length);
  assert.equal(db.prepare('SELECT count(*) n FROM prizes').get()!.n, 0);
  for (const { id, count } of content.prizes) {
    const codes = Array.from({ length: count + 1 }, (_, i) => `${id}-${i}`).join('\n');
    assert.equal((await call(`/admin/codes?token=admin&kind=${id}`, codes)).added, count);
  }
  const result = await draw();
  assert.equal(result.winners.length, 20);
  assert.equal(result.winners[0].player, '19');
  assert.equal(result.winners.at(-1).player, '22');
  assert.equal((await call('/api/prizes', undefined, '19')).mine.code, 'place-1-0');
  assert.equal((await call('/api/prizes', undefined, '20')).mine, null);
  offline.add('19');
  assert.deepEqual(await draw(), result);
  assert.match(await call('/admin?token=admin'), /places-11-20/);
});
