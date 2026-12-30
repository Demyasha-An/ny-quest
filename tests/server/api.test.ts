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

const START = Date.parse('2027-01-01T10:00:00Z');

async function setup(t: TestContext, env: NodeJS.ProcessEnv = {}, existing?: ReturnType<typeof openDb>) {
  const cfg = config({
    CAMPAIGN_START: '2027-01-01',
    BOT_TOKEN: 'bot', SESSION_SECRET: 'secret', PUBLIC_URL: 'https://game.example',
    CABINET_URL: 'https://cab.example', ADMIN_TOKEN: 'admin', SUPERUSER_IDS: '99',
    CHANNEL_ID: 'channel', REZEIS_API_KEY: 'key', REZEIS_ORIGIN: 'https://panel.example', ...env,
  });
  let now = START;
  const content = loadContent();
  const db = existing ?? openDb(':memory:');
  const left = new Set<string>();
  const trial = new Set<string>();
  const offline = new Set<string>();
  const seen: string[] = [];
  const server = api(cfg, db, content, '', () => now, async url => {
    const u = new URL(url);
    seen.push(url);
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
  t.after(() => { server.close(); if (!existing) db.close(); });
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
  /** Засевает игрока напрямую в БД: total — турнирный результат, best — старый, в рейтинг не входит. */
  function seed(id: string, catches?: number, at = now) {
    register(db, content, { id, name: `p${id}` }, null, true);
    const { state } = loadGame(db, id, content)!;
    if (catches !== undefined) state.game.total = { catches, at };
    save(db, id, state);
  }
  const event = (id: string, event: unknown, status = 200) => call('/api/event', { event }, id, status);
  const tick = (ms: number) => { now += ms; };
  /** Полная попытка с одним попаданием в открытый дымоход. */
  async function playRound(id: string) {
    const { game } = content;
    const roundSeed = (await event(id, { type: 'roundStart' })).state.game.round.seed;
    const landing = (time: number) => targetsFor(roundSeed, time + game.flightMs / 1000, game.duration)[0]!;
    let time = 0;
    while (time < game.duration && !(landing(time).open && targetsFor(roundSeed, time, game.duration)[0]!.open)) time += 0.25;
    const target = landing(time);
    tick(time * 1000);
    await event(id, { type: 'throw', seed: roundSeed, time, x: target.x, y: target.y });
    tick(game.duration * 1000 - time * 1000);
    return event(id, { type: 'roundFinish', seed: roundSeed });
  }
  return { db, content, login, seed, event, call, playRound, seen, left, trial, offline, tick, now: () => now };
}

test('репетиция 2–12 января: тренировка → турнир → 20 призов без внешней сети', async t => {
  const env = { CAMPAIGN_START: '2027-01-02', CAMPAIGN_DAYS: '11', OPEN_ACCESS: '0',
    DRAW_AT: '2027-01-12T20:00:00+03:00' };
  const training = await setup(t, { ...env, TRAINING_ONLY: '1' });
  await training.login('1');
  await training.event('1', { type: 'tap' });
  await training.playRound('1');
  assert.deepEqual(training.seen, []);
  const live = await setup(t, env, training.db);
  const { db, content, call, tick, now, login, event, playRound } = live;
  const start = Date.parse('2027-01-02T00:00:00+03:00');
  tick(start - now());
  const first = (await login('1')).bootstrap;
  assert.equal(first.config.day, 1);
  assert.equal(first.state.tapper.count, 0);
  assert.equal((await call('/api/leaderboard', undefined, '1')).total, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM resets').get()!.n, 1);
  await login('2', loadGame(db, '1', content)!.referralCode);
  for (let day = 1; day <= 11; day++) {
    tick(start + (day - 1) * 86400000 - now());
    const player = (await login('2')).bootstrap;
    assert.equal(player.config.day, day);
    assert.equal(player.state.streak.days, day);
    const taps = day === 1 ? 1000 : day === 2 ? 910 : 834;
    for (let i = 1; i <= taps; i++) {
      tick(100);
      const { result } = await event('2', { type: 'tap' });
      assert.equal(result.daysGained, i === taps ? 3 : 0);
      assert.equal(result.ratingGained, day === 1 && i === 200 ? 20 : 0);
    }
    for (let round = 0; round < 3; round++) {
      const { result } = await playRound('2');
      assert.equal(result.ratingGained, 1 + (round ? 0 : Math.min(day - 1, 2)));
    }
    await event('2', { type: 'roundStart' }, 400);
  }
  assert.equal((await call('/api/bootstrap', undefined, '2')).pendingDays, 33);
  assert.equal((await call('/admin/days.csv?token=admin')).trim().split('\r\n').length, 12);
  for (let i = 3; i <= 21; i++) {
    await login(String(i));
    await playRound(String(i));
  }
  const board = await call('/api/leaderboard', undefined, '2');
  assert.equal(board.total, 21);
  assert.deepEqual(board.top.slice(0, 2).map((p: { catches: number }) => p.catches), [72, 50]);
  for (const { id, count } of content.prizes) {
    const codes = Array.from({ length: count }, (_, i) => `TEST-${id}-${i}`).join('\n');
    assert.equal((await call(`/admin/codes?token=admin&kind=${id}`, codes)).added, count);
  }
  tick(Date.parse(env.DRAW_AT) - now() - 1);
  const draw = (status = 200) => call('/admin/draw?token=admin', '', undefined, status);
  assert.equal((await draw(409)).error, 'draw_not_due');
  tick(1);
  await event('1', { type: 'tap' }, 409);
  live.left.add('1');
  const prizes = await draw();
  assert.equal(prizes.winners.length, 20);
  assert.equal(prizes.winners[0].player, '2');
  assert.equal((await call('/api/prizes', undefined, '21')).mine.place, 20);
  assert.deepEqual(await draw(), prizes);
  assert.equal(db.prepare('SELECT count(DISTINCT code) n FROM prizes').get()!.n, 20);
});

test('training only: реальные результаты без запросов панели, рефералов и наград даже после старта', async t => {
  const { db, content, login, event, call, playRound, seen } = await setup(t, {
    TRAINING_ONLY: '1', OPEN_ACCESS: '0', BOT_USERNAME: 'example',
  });
  const { bootstrap } = await login('1');
  assert.equal(bootstrap.config.trainingOnly, true);
  assert.equal(bootstrap.config.inviteUrl, '');
  assert.equal(bootstrap.config.cabinetUrl, '');
  assert.equal(bootstrap.subscription.status, 'disabled');
  await login('2', loadGame(db, '1', content)!.referralCode);
  assert.equal(db.prepare('SELECT * FROM referrals').get(), undefined);
  assert.equal((await call('/api/subscription', undefined, '1')).status, 'disabled');
  assert.equal((await call('/api/bootstrap', undefined, '1')).config.day, 0);
  assert.equal((await call('/api/leaderboard', undefined, '1')).total, 0);
  await playRound('1');
  assert.deepEqual((await call('/api/leaderboard', undefined, '1')).top, [{ place: 1, name: 'p1', catches: 1 }]);
  const { state } = loadGame(db, '1', content)!;
  state.tapper.count = content.tapper.goal - 1;
  save(db, '1', state);
  const { result } = await event('1', { type: 'tap' });
  assert.equal(result.tapperDone, true);
  assert.equal(result.daysGained, 0);
  assert.equal(db.prepare('SELECT * FROM days_ledger').get(), undefined);
  assert.equal(db.prepare("SELECT value FROM kv WHERE key='phase'").get()?.value, 'prestart');
  await call('/admin/days.csv?token=admin', undefined, undefined, 409);
  assert.equal((await call('/admin/draw?token=admin', '', undefined, 409)).error, 'training_only');
  assert.deepEqual(seen, []);
});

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
  const finished = await event('1', finish);
  assert.equal(finished.state.game.total!.catches, 1);
  assert.equal(finished.state.game.best.catches, 1);
  await start();
  await start();
  assert.equal((await event('1', { type: 'roundStart' }, 400)).error, 'daily_limit');
});

test('tapper pays days once per day: unique ledger, CSV, idempotent mark, no transfer', async t => {
  const { content, db, login, call, event, tick, seen } = await setup(t);
  content.tapper.goal = 1;
  await login('1');
  db.exec(`INSERT INTO codes VALUES('REAL','old'); INSERT INTO gifts VALUES('1','old','REAL');
    INSERT INTO test_claims VALUES('1','test','FAKE')`);
  for (const type of ['invited', 'referral']) assert.equal((await event('1', { type }, 400)).error, 'unknown_event');
  const done = await event('1', { type: 'tap', date: '2099-12-01' });
  assert.equal(done.result.tapperDone, true);
  assert.equal(done.result.daysGained, content.tapper.days);
  assert.equal(done.result.pointsGained, 0);
  tick(100);
  assert.equal((await event('1', { type: 'tap' }, 400)).error, 'already_claimed');
  const bootstrap = () => call('/api/bootstrap', undefined, '1');
  const first = await bootstrap();
  assert.equal(first.pendingPoints, 0);
  assert.equal(first.pendingDays, content.tapper.days);
  assert.equal(first.earnedDays, content.tapper.days);
  assert.deepEqual(first.codes, { old: 'REAL' });
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 0);
  const csv = () => call('/admin/days.csv?token=admin');
  assert.equal(await csv(),
    `id,player,days,ref,created\r\n1,1,${content.tapper.days},2027-01-01,2027-01-01T10:00:00.000Z\r\n`);
  const mark = () => call('/admin/days/mark?token=admin', { ids: [1, 1] });
  assert.equal((await mark()).marked, 1);
  assert.equal((await mark()).marked, 0);
  assert.equal((await bootstrap()).pendingDays, 0);
  assert.equal((await bootstrap()).earnedDays, content.tapper.days);
  assert.equal(await csv(), 'id,player,days,ref,created\r\n');
  tick(86400000);
  await event('1', { type: 'tap' });
  assert.equal(db.prepare('SELECT count(*) n FROM days_ledger').get()!.n, 2);
  assert.equal((await bootstrap()).pendingDays, content.tapper.days);
  // Дни никуда не переводятся: наружу уходят только проверки канала и подписки.
  for (const url of seen) assert.match(url, /^https:\/\/(api\.telegram\.org\/botbot\/getChatMember\?|panel\.example\/api\/internal\/user\/subscription\?)/);
});

test('days are not accrued before the campaign, for superusers or dev accounts', async t => {
  const { content, db, login, event, call } = await setup(t, { CAMPAIGN_START: '2027-01-02', OPEN_ACCESS: '1' });
  content.tapper.goal = 1;
  await login('1');
  const early = await event('1', { type: 'tap' });
  assert.equal(early.result.tapperDone, true);
  assert.equal(db.prepare('SELECT count(*) n FROM days_ledger').get()!.n, 0);
  assert.equal((await call('/api/bootstrap', undefined, '1')).pendingDays, 0);
});

test('superuser and dev accounts never receive days', async t => {
  const { content, db, login, event, call } = await setup(t, { DEV_MODE: '1', CHANNEL_ID: '', REZEIS_API_KEY: '' });
  content.tapper.goal = 1;
  await login('99');
  await event('99', { type: 'tap' });
  const dev = await call('/api/session', { dev: true, devId: 'tester' });
  await call('/api/event', { event: { type: 'tap' } }, 'dev:tester');
  assert.equal(db.prepare('SELECT count(*) n FROM days_ledger').get()!.n, 0);
  assert.equal((await call('/api/bootstrap', undefined, '99')).earnedDays, 0);
  assert.equal(dev.bootstrap.earnedDays, 0);
});

test('days and points reach the cabinet only for players who pass the check now, even in open access', async t => {
  const { content, db, login, call, event, left, offline } = await setup(t, { OPEN_ACCESS: '1' });
  content.tapper.goal = 1;
  await login('1');
  await login('2');
  await event('1', { type: 'tap' });
  await event('2', { type: 'tap' });
  for (const id of ['1', '2'])
    db.prepare('INSERT INTO points_ledger(player,delta,reason,ref,created) VALUES(?,?,?,?,?)').run(id, 50, 'referral', '9', START);
  const days = () => call('/admin/days.csv?token=admin');
  const points = () => call('/admin/points.csv?token=admin');
  assert.equal((await days()).trim().split('\r\n').length, 3);
  assert.equal((await points()).trim().split('\r\n').length, 3);
  left.add('2');
  assert.equal(await days(),
    `id,player,days,ref,created\r\n1,1,${content.tapper.days},2027-01-01,2027-01-01T10:00:00.000Z\r\n`);
  assert.equal(await points(), 'id,telegramId,delta,reason,createdAt\r\n1,1,50,referral,2027-01-01T10:00:00.000Z\r\n');
  offline.add('1');
  await call('/admin/days.csv?token=admin', undefined, undefined, 503);
  await call('/admin/points.csv?token=admin', undefined, undefined, 503);
});

test('a friend counts after real taps, not after the boosted counter; both sides get rating, nobody gets points', async t => {
  const { content, db, login, event, tick, call } = await setup(t);
  const need = content.referral.minTaps;
  assert.equal(need, 200);
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  await login('2', ref);
  const tap = () => { tick(100); return event('2', { type: 'tap' }); };
  const confirmed = () => Number(db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n);
  await tap();
  tick(86400000);
  await tap();
  tick(86400000);
  // На третий день серия ускоряет тапалку: счётчик обгоняет реальные нажатия.
  for (let i = 2; i < need - 1; i++) await tap();
  const boosted = loadGame(db, '2', content)!.state;
  assert.equal(boosted.tapper.realTaps, need - 1);
  assert.ok(boosted.tapper.count >= need);
  assert.equal(confirmed(), 0);
  assert.equal(boosted.game.total, null);
  const done = await tap();
  assert.equal(done.state.tapper.realTaps, need);
  const board = await call('/api/leaderboard', undefined, '2');
  assert.deepEqual(board.top.map((entry: { catches:number }) => entry.catches), [50,20]);
  assert.equal(board.me.place, 2);
  assert.equal(done.result.ratingGained, content.referral.invited);
  assert.equal(done.result.pointsGained, 0);
  assert.equal(done.state.game.total!.catches, content.referral.invited);
  assert.equal(loadGame(db, '1', content)!.state.game.total!.catches, content.referral.inviter);
  assert.equal(done.state.points, 0);
  assert.equal(loadGame(db, '1', content)!.state.points, 0);
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 0);
  assert.equal(confirmed(), 1);
  // Дедупликация: повторный вход и новые нажатия друга ничего не добавляют.
  await login('2', ref);
  await tap();
  await tap();
  assert.equal(confirmed(), 1);
  assert.equal(loadGame(db, '1', content)!.state.game.total!.catches, content.referral.inviter);
  assert.equal(loadGame(db, '2', content)!.state.game.total!.catches, content.referral.invited);
});

test('referral confirmation is strict: open access does not bypass a fresh check of both sides', async t => {
  const { content, db, login, event, tick, left, trial } = await setup(t, { OPEN_ACCESS: '1' });
  content.referral.minTaps = 2;
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  await login('2', ref);
  const tap = () => { tick(100); return event('2', { type: 'tap' }); };
  const confirmed = () => Number(db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n);
  await tap();
  left.add('1');
  await tap();
  assert.equal(confirmed(), 0);
  left.clear();
  trial.add('2');
  await tap();
  assert.equal(confirmed(), 0);
  trial.clear();
  const done = await tap();
  assert.equal(confirmed(), 1);
  assert.equal(done.result.ratingGained, content.referral.invited);
  assert.equal(loadGame(db, '1', content)!.state.game.total!.catches, content.referral.inviter);
});

test('friends are capped, testers and pre-start or post-draw taps never confirm a referral', async t => {
  const { content, db, login, event, tick } = await setup(t, { OPEN_ACCESS: '1' });
  content.referral.minTaps = 2;
  content.referral.maxFriends = 1;
  const confirmed = () => Number(db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n);
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  const tap = (id: string) => { tick(100); return event(id, { type: 'tap' }); };
  await login('2', ref);
  await tap('2');
  await tap('2');
  assert.equal(confirmed(), 1);
  await login('3', ref);
  await tap('3');
  await tap('3');
  assert.equal(confirmed(), 1);
  await login('5');
  await login('99', `ref_${loadGame(db, '5', content)!.referralCode}`);
  await tap('99');
  await tap('99');
  assert.equal(confirmed(), 1);
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 0);
});

test('pre-start and post-draw taps never confirm a friend', async t => {
  const { content, db, login, event, tick } = await setup(t, { CAMPAIGN_START: '2027-01-02', OPEN_ACCESS: '1' });
  content.referral.minTaps = 2;
  const confirmed = () => Number(db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n);
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  await login('2', ref);
  for (let i = 0; i < 3; i++) { tick(100); await event('2', { type: 'tap' }); }
  assert.equal(confirmed(), 0);
  assert.equal(loadGame(db, '2', content)!.state.game.total, null);
  const after = await setup(t, { DRAW_AT: '2027-01-02T10:00:00Z', OPEN_ACCESS: '1' });
  after.content.referral.minTaps = 2;
  await after.login('1');
  await after.login('2', `ref_${loadGame(after.db, '1', after.content)!.referralCode}`);
  after.tick(25 * 3600000);
  await after.event('2', { type: 'tap' }, 409);
  assert.equal(Number(after.db.prepare('SELECT count(*) n FROM referrals WHERE confirmed=1').get()!.n), 0);
});

test('bootstrap advances the day streak on the current state and keeps it', async t => {
  const { login, event, call, tick } = await setup(t);
  await login('1');
  await event('1', { type: 'tap' });
  assert.deepEqual((await call('/api/bootstrap', undefined, '1')).state.streak, { date: '2027-01-01', days: 1 });
  tick(86400000);
  assert.deepEqual((await call('/api/bootstrap', undefined, '1')).state.streak, { date: '2027-01-02', days: 2 });
  assert.deepEqual((await call('/api/bootstrap', undefined, '1')).state.streak, { date: '2027-01-02', days: 2 });
  tick(3 * 86400000);
  assert.deepEqual((await call('/api/bootstrap', undefined, '1')).state.streak, { date: '2027-01-05', days: 1 });
});

test('pre-start play is reset once at the real campaign start, old data stays in a snapshot', async t => {
  const { content, db, login, event, call, playRound, tick } = await setup(t, { CAMPAIGN_START: '2027-01-02', OPEN_ACCESS: '1' });
  await login('1');
  const ref = `ref_${loadGame(db, '1', content)!.referralCode}`;
  await login('2', ref);
  await playRound('1');
  await event('1', { type: 'tap' });
  db.prepare('INSERT INTO points_ledger(player,delta,reason,ref,created) VALUES(?,?,?,?,?)').run('1', 70, 'referral', '2', START);
  const before = loadGame(db, '1', content)!.state;
  assert.equal(before.game.total!.catches, 1);
  assert.equal(before.streak.days, 1);
  assert.equal(before.tapper.realTaps, 1);
  assert.equal(db.prepare('SELECT count(*) n FROM resets').get()!.n, 0);
  tick(86400000);
  const after = (await call('/api/bootstrap', undefined, '1')).state;
  assert.deepEqual(after.game, { date: null, attempts: 0, best: null, total: null, bonusDate: null, round: null });
  assert.deepEqual(after.streak, { date: '2027-01-02', days: 1 });
  assert.deepEqual(after.tapper, { date: null, count: 0, realTaps: 0, todayTaps: 0, lastTap: 0, doneDate: null });
  assert.equal(after.points, before.points);
  assert.equal(db.prepare('SELECT count(*) n FROM points_ledger').get()!.n, 1);
  assert.equal(db.prepare('SELECT * FROM referrals WHERE guest=2').get()!.host, '1');
  const snapshots = db.prepare('SELECT player,snapshot,created FROM resets ORDER BY player').all();
  assert.deepEqual(snapshots.map(r => r.player), ['1', '2']);
  assert.equal(JSON.parse(String(snapshots[0]!.snapshot)).game.total.catches, 1);
  const stamp = snapshots[0]!.created;
  // Второй раз ничего не сносится, а новая игра считается с чистого листа.
  await call('/api/bootstrap', undefined, '1');
  assert.equal(db.prepare('SELECT count(*) n FROM resets').get()!.n, 2);
  assert.equal(db.prepare("SELECT created FROM resets WHERE player='1'").get()!.created, stamp);
  await event('1', { type: 'tap' });
  const fresh = loadGame(db, '1', content)!.state;
  assert.equal(fresh.tapper.realTaps, 1);
  assert.equal(fresh.streak.days, 1);
  assert.equal(fresh.game.total, null);
});

test('a database first seen during the campaign keeps its valid states', async t => {
  const { seed, db, call, login } = await setup(t);
  seed('1', 4);
  await login('1');
  const boot = await call('/api/bootstrap', undefined, '1');
  assert.equal(boot.state.game.total!.catches, 4);
  assert.equal(db.prepare('SELECT count(*) n FROM resets').get()!.n, 0);
  assert.equal(db.prepare("SELECT value FROM kv WHERE key='phase'").get()!.value, 'campaign');
});

test('nothing can change the game after drawAt, reads and the draw stay available', async t => {
  const { content, db, login, event, call, playRound, tick } = await setup(t, { DRAW_AT: '2027-01-02T10:00:00Z' });
  content.tapper.goal = 1;
  await login('1');
  await playRound('1');
  await event('1', { type: 'tap' });
  const before = (await call('/api/bootstrap', undefined, '1')).state;
  assert.equal(db.prepare('SELECT count(*) n FROM days_ledger').get()!.n, 1);
  tick(25 * 3600000);
  for (const payload of [{ type: 'tap' }, { type: 'roundStart' }, { type: 'roundFinish', seed: 1 }])
    assert.equal((await event('1', payload, 409)).error, 'draw_closed');
  assert.equal((await call('/api/reset', {}, '1', 409)).error, 'draw_closed');
  const after = await call('/api/bootstrap', undefined, '1');
  assert.equal(after.config.campaignActive, false);
  assert.deepEqual(after.state, before);
  assert.equal((await call('/api/leaderboard', undefined, '1')).total, 1);
  assert.equal((await call('/admin/days.csv?token=admin')).trim().split('\r\n').length, 2);
  assert.equal((await call('/admin/draw?token=admin', '', undefined, 409)).error, 'missing_codes');
});

test('ranking and atomic draw use total only: ties, zero score, top 20, fresh checks, shortages and replay', async t => {
  const { seed, content, db, login, call, trial, left, offline, event, tick } = await setup(t, { OPEN_ACCESS: '1', DRAW_AT:'2027-01-02T10:00:00Z' });
  for (let i = 1; i <= 21; i++) seed(String(i), 5, 100 - i);
  seed('22', 0);
  seed('23');
  seed('99', 15);
  seed('dev:one', 19);
  // Старый best не участвует: у игрока 23 результата в total нет, у 24 total меньше best.
  register(db, content, { id: '24', name: 'p24' }, null, true);
  const stale = loadGame(db, '24', content)!.state;
  stale.game.best = { catches: 999, at: 1 };
  stale.game.total = { catches: 1, at: 1 };
  save(db, '24', stale);
  const noTotal = loadGame(db, '23', content)!.state;
  noTotal.game.best = { catches: 50, at: 1 };
  save(db, '23', noTotal);
  trial.add('21');
  left.add('20');
  await login('20');
  await event('20', { type: 'tap' });
  const board = await call('/api/leaderboard', undefined, '22');
  assert.equal(board.total, 23);
  assert.equal(board.top.length, 20);
  assert.equal(board.top[0].name, 'p21');
  assert.equal(board.top.at(-1).name, 'p2');
  assert.deepEqual(board.me, { place: 23, catches: 0, name: 'p22' });
  const draw = (status = 200) => call('/admin/draw?token=admin', '', undefined, status);
  await call('/admin/draw', '', undefined, 403);
  assert.equal((await draw(409)).error, 'draw_not_due');
  tick(86400000);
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
  assert.equal(result.winners.at(-1).player, '24');
  assert.equal((await call('/api/prizes', undefined, '19')).mine.code, 'place-1-0');
  assert.equal((await call('/api/prizes', undefined, '20')).mine, null);
  assert.equal((await call('/api/prizes', undefined, '23')).mine, null);
  offline.add('19');
  assert.deepEqual(await draw(), result);
  assert.match(await call('/admin?token=admin'), /places-11-20/);
});
