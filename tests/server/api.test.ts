import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseCommand } from '../../bot/index.ts';
import { api } from '../../server/api.ts';
import { config } from '../../server/config.ts';
import { loadContent } from '../../server/content.ts';
import { openDb } from '../../server/db.ts';
import type { Content } from '../../src/core/index.ts';

const content = loadContent();
/** Набор с дешёвыми наградами: хватает одного-двух забегов. */
const cheap: Content = {
  ...content,
  rewards: [
    { id: 'basic', title: 'Скидка 20%', description: 'Промокод на скидку 20%.', price: 100, icon: '🎟️' },
    { id: 'secret', title: 'Скидка 30%', description: 'Промокод на скидку 30%.', price: 300, icon: '💎' },
  ],
};

const ROUTES = {
  secret: ['mittens', 'tea', 'hares', 'glasses', 'bell'],
  warm: ['mittens', 'tea', 'hares', 'glasses', 'sing'],
  rush: ['alley', 'skates', 'race', 'crank', 'countdown'],
  surprise: ['wrap', 'tin', 'lanterns', 'marks', 'pop'],
  perfect: ['wrap', 'skates', 'hares', 'marks', 'chimes'],
};

async function setup(t: TestContext, custom: Content = content) {
  const dir = mkdtempSync(join(tmpdir(), 'ny-http-'));
  writeFileSync(join(dir, 'index.html'), 'game');
  writeFileSync(join(dir, 'server.js'), 'private');
  const db = openDb(join(dir, 'test.db'));
  const cfg = config({ DEV_MODE: '1', ADMIN_TOKEN: randomUUID(), BOT_USERNAME: 'ny_test_bot' });
  let now = Date.parse('2027-01-01T21:05:00Z');
  const server = api(cfg, db, custom, dir, () => now);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const base = `http://127.0.0.1:${address.port}`;

  function http(path: string, payload?: unknown, token = '') {
    return fetch(base + path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
  }
  async function json(path: string, payload?: unknown, token = '', status = 200) {
    const res = await http(path, payload, token);
    const data = await res.json();
    assert.equal(res.status, status, `${path}: ${JSON.stringify(data)}`);
    return data;
  }
  const login = (devId: string, ref?: string) => json('/api/session', { dev: true, devId, ref });
  const bootstrap = (token: string) => json('/api/bootstrap', undefined, token);
  const event = (token: string, value: unknown, status = 200) => json('/api/event', { event: value }, token, status);
  const claim = (token: string, reward: string, status = 409) =>
    json('/api/reward/claim', { reward }, token, status);

  async function run(token: string, questId: string, choices: string[]) {
    await event(token, { type: 'start', questId });
    let response = await event(token, { type: 'choose', choiceId: choices[0] });
    for (const choiceId of choices.slice(1)) response = await event(token, { type: 'choose', choiceId });
    assert.equal(response.result.finished, true, JSON.stringify(response));
    return response;
  }

  return { cfg, db, http, json, login, bootstrap, event, claim, run, advance: () => { now += 60000; } };
}

test('HTTP session, full run and persisted progress', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const finished = await s.run(token, 'tower', ROUTES.secret);
  assert.equal(finished.result.ending.id, 'secret');
  assert.deepEqual(finished.state.endings, ['secret']);
  assert.deepEqual((await s.bootstrap(token)).state, finished.state);
  assert.deepEqual((await s.login('one')).bootstrap.state, finished.state);
});

test('Daily ignores client date and day, rejects repeats', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const event = { type: 'claimDaily', day: 8, date: '2099-01-01' };
  const res = await s.event(token, event);
  assert.equal(res.state.daily.lastDate, '2027-01-02');
  assert.equal(res.result.gift.day, 2);
  assert.equal((await s.event(token, event, 400)).error, 'already_claimed');
});

test('Gift issuance by sparks, empty pool and private codes on both bootstrap routes', async t => {
  const s = await setup(t, cheap);
  const { token } = await s.login('one');
  assert.equal((await s.claim(token, 'basic')).error, 'not_enough_sparks');
  assert.equal((await s.claim(token, 'nope', 400)).error, 'bad_reward');
  const finished = await s.run(token, 'tower', ROUTES.secret);
  assert.equal(finished.state.sparks, 228);
  const beforePool = await s.bootstrap(token);
  assert.equal(beforePool.rewards.basic, 'empty');
  assert.equal(beforePool.rewards.secret, 'locked');
  assert.equal((await s.claim(token, 'basic')).error, 'pool_empty');

  const codes = `/admin/codes?token=${s.cfg.adminToken}`;
  assert.deepEqual(await s.json(`${codes}&kind=basic`, 'TEST-A\nTEST-A\n'), { added: 1 });
  assert.deepEqual(await s.json(`${codes}&kind=secret`, 'TEST-S\n'), { added: 1 });
  const claimed = await s.claim(token, 'basic', 200);
  assert.equal(claimed.code, 'TEST-A');
  assert.equal(claimed.state.sparks, 228 - 100);
  assert.deepEqual(claimed.rewards, { basic: 'claimed', secret: 'locked' });
  assert.equal((await s.claim(token, 'basic')).error, 'already_claimed');
  assert.equal((await s.claim(token, 'secret')).error, 'not_enough_sparks');
  for (const route of [ROUTES.warm, ROUTES.rush]) await s.run(token, 'tower', route);
  assert.equal((await s.claim(token, 'secret')).error, 'not_enough_sparks');
  await s.run(token, 'tower', ROUTES.surprise);
  const beforeSecret = (await s.bootstrap(token)).state.sparks;
  assert.equal(beforeSecret, 313);
  const secretClaim = await s.claim(token, 'secret', 200);
  assert.equal(secretClaim.code, 'TEST-S');
  assert.equal(secretClaim.state.sparks, beforeSecret - 300);
  assert.equal(secretClaim.rewards.basic, 'claimed');
  assert.equal(secretClaim.rewards.secret, 'claimed');
  const expected = { basic: 'TEST-A', secret: 'TEST-S' };
  assert.deepEqual((await s.bootstrap(token)).codes, expected);
  assert.deepEqual((await s.login('one')).bootstrap.codes, expected);

  const other = await s.login('two');
  assert.deepEqual(other.bootstrap.codes, {});
  await s.run(other.token, 'tower', ROUTES.secret);
  const otherBootstrap = await s.bootstrap(other.token);
  assert.equal(otherBootstrap.rewards.basic, 'empty');
  assert.equal(otherBootstrap.rewards.secret, 'locked');
  assert.equal((await s.claim(other.token, 'basic')).error, 'pool_empty');
  assert.deepEqual((await s.bootstrap(other.token)).codes, {});
});

test('Referral only on first registration, never self or client event', async t => {
  const s = await setup(t);
  const host = await s.login('host');
  const invite = new URL(host.bootstrap.config.inviteUrl);
  assert.equal(`${invite.origin}${invite.pathname}`, 'https://t.me/ny_test_bot');
  const command = parseCommand(`/start ${invite.searchParams.get('start')}`);
  assert.equal(command?.action, 'start');
  assert.match(command?.ref ?? '', /^[\w-]{12}$/);
  const ref = command!.ref!;
  await s.login('host', ref);
  await s.login('existing');
  await s.login('existing', ref);
  assert.equal((await s.bootstrap(host.token)).state.referrals, 0);
  await s.login('guest', `ref_${ref}`);
  const guest = await s.login('guest', ref);
  await s.event(host.token, { type: 'referral' }, 400);
  await s.event(host.token, { type: 'invited' }, 400);
  const { state } = await s.bootstrap(host.token);
  assert.equal(state.referrals, 1);
  // 30 за приглашение и 50 за достижение.
  assert.equal(state.sparks, content.sparks.referral + content.achievements.find(a => a.id === 'friend-1')!.sparks);
  assert.deepEqual(state.achievements, ['friend-1']);
  // Приглашённый получает свой бонус один раз: повторный вход его не повторяет.
  assert.equal(guest.bootstrap.state.sparks, content.sparks.invited);
  assert.equal((await s.bootstrap(guest.token)).state.sparks, content.sparks.invited);
});

test('Приглашение, полученное до старта кампании, начисляется после старта', async t => {
  const s = await setup(t);
  const host = await s.login('host');
  const ref = new URL(host.bootstrap.config.inviteUrl).searchParams.get('start')!.replace('ref_', '');
  s.cfg.start = '2027-01-03';
  s.db.prepare('INSERT INTO chats VALUES(?,?,?,?,?)').run('dev:guest', 'chat', ref, 1, null);

  const before = await s.login('guest');
  assert.equal(before.bootstrap.config.campaignActive, false);
  assert.equal((await s.bootstrap(host.token)).state.referrals, 0);

  s.cfg.start = '2027-01-01';
  await s.login('guest');
  const { state } = await s.bootstrap(host.token);
  assert.equal(state.referrals, 1);
  assert.equal(state.sparks, content.sparks.referral + content.achievements.find(a => a.id === 'friend-1')!.sparks);

  // Повторный вход и параметр клиента не начисляют второй раз.
  await s.login('guest');
  await s.login('guest', `ref_${ref}`);
  assert.equal((await s.bootstrap(host.token)).state.referrals, 1);
});

test('Поединок через API: дату считает сервер, второй поединок не начать', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const finished = await s.run(token, 'tower', ROUTES.secret);
  const sparks = finished.state.sparks;

  const started = await s.event(token, { type: 'duel', heroId: 'elochik', mode: 'duel', date: '2099-01-01' });
  assert.equal(started.state.battle.duel?.heroId, 'elochik');
  // Дату поединка подставляет сервер: клиентская дата игнорируется.
  assert.equal(started.state.battle.day, '2027-01-02');
  assert.equal(started.state.battle.today, 1);
  assert.equal(started.state.sparks, sparks - content.battles.rules.entry);

  assert.equal((await s.event(token, { type: 'duel', heroId: 'dvornik', mode: 'duel', date: '2099-01-01' }, 400)).error, 'battle_busy');
  assert.equal((await s.event(token, { type: 'round', move: 'signature' }, 400)).error, 'bad_move');

  const round = await s.event(token, { type: 'round', move: 'time' });
  assert.equal(round.result.battle?.round.theirs, 'warmth');
  assert.equal(round.result.battle?.round.outcome, 'win');
  assert.equal(round.state.battle.duel?.theirs, content.battles.rules.hearts - 1);
  assert.deepEqual((await s.bootstrap(token)).state.battle, round.state.battle);
});

test('Inactive campaign blocks events and codes', async t => {
  const s = await setup(t);
  s.cfg.days = 1;
  const { token, bootstrap } = await s.login('one');
  assert.equal(bootstrap.config.day, 0);
  assert.equal((await s.event(token, { type: 'start', questId: 'tower' }, 400)).error, 'campaign_over');
  assert.equal((await s.claim(token, 'basic')).error, 'campaign_over');
});

test('До старта кампании события закрыты, конфиг содержит дату старта', async t => {
  const s = await setup(t);
  s.cfg.start = '2027-01-03';
  const { token, bootstrap } = await s.login('one');
  assert.equal(bootstrap.config.campaignActive, false);
  assert.equal(bootstrap.config.startDate, '2027-01-03');
  assert.equal(bootstrap.config.day, 0);
  assert.equal((await s.event(token, { type: 'start', questId: 'tower' }, 400)).error, 'campaign_over');
});

test('Квесты открываются по порядку, старый клиент открывает первый', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  assert.equal((await s.event(token, { type: 'start', questId: 'express' }, 400)).error, 'quest_locked');
  assert.equal((await s.event(token, { type: 'start', questId: 'nope' }, 400)).error, 'unknown_quest');
  const legacy = await s.event(token, { type: 'start' });
  assert.equal(legacy.state.questId, 'tower');
  await s.run(token, 'tower', ROUTES.surprise);
  const next = await s.event(token, { type: 'start', questId: 'express' });
  assert.equal(next.state.questId, 'express');
  assert.equal(next.state.sceneId, 'station');
});

test('Тестовый аккаунт играет до старта, получает тестовые коды и не трогает пул', async t => {
  const s = await setup(t, cheap);
  s.cfg.start = '2027-01-03';
  s.cfg.superusers = ['dev:boss'];
  const codes = `/admin/codes?token=${s.cfg.adminToken}`;
  await s.json(`${codes}&kind=basic`, 'REAL-1');
  await s.json(`${codes}&kind=secret`, 'REAL-S1');

  const boss = await s.login('boss');
  assert.equal(boss.bootstrap.player.superuser, true);
  assert.equal(boss.bootstrap.config.campaignActive, true);
  assert.equal(boss.bootstrap.config.day, 1);

  for (const route of Object.values(ROUTES)) await s.run(boss.token, 'tower', route);
  s.advance();
  assert.equal((await s.event(boss.token, { type: 'claimDaily' })).result.gift.day, 1);

  const beforeBasic = (await s.bootstrap(boss.token)).state.sparks;
  const claimedBasic = await s.claim(boss.token, 'basic', 200);
  assert.equal(claimedBasic.code, 'TEST-BASIC');
  assert.equal(claimedBasic.state.sparks, beforeBasic - 100);
  assert.equal(claimedBasic.rewards.basic, 'claimed');
  const beforeSecret = claimedBasic.state.sparks;
  const claimedSecret = await s.claim(boss.token, 'secret', 200);
  assert.equal(claimedSecret.code, 'TEST-SECRET');
  assert.equal(claimedSecret.state.sparks, beforeSecret - 300);
  assert.equal(claimedSecret.rewards.secret, 'claimed');
  assert.equal((await s.claim(boss.token, 'basic', 409)).error, 'already_claimed');
  assert.deepEqual((await s.bootstrap(boss.token)).codes, { basic: 'TEST-BASIC', secret: 'TEST-SECRET' });

  const page = await (await s.http(`/admin?token=${s.cfg.adminToken}`)).text();
  assert.match(page, /\(basic\): выдано 0 из 1/);
  assert.match(page, /\(secret\): выдано 0 из 1/);
  assert.match(page, /Игроков: 0/);
  const csv = await (await s.http(`/admin/export.csv?token=${s.cfg.adminToken}`)).text();
  assert.equal(csv.trim(), 'id,sparks,runs,endings,achievements,wins,referrals,basic,secret');

  const other = await s.login('one');
  assert.equal(other.bootstrap.player.superuser, undefined);
  assert.equal((await s.event(other.token, { type: 'start', questId: 'tower' }, 400)).error, 'campaign_over');
  await s.json('/api/reset', {}, other.token, 403);

  const fresh = await s.json('/api/reset', {}, boss.token, 200);
  assert.equal(fresh.state.endings.length, 0);
  assert.equal(fresh.state.sparks, 0);
  assert.deepEqual(fresh.rewards, { basic: 'locked', secret: 'locked' });
  assert.deepEqual(fresh.codes, {});
});

test('Separate rate limits per player expire after one minute', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const event = { type: 'start', questId: 'tower' };
  for (let i = 0; i < 30; i++) await s.event(token, event);
  await s.event(token, event, 429);
  for (let i = 0; i < 10; i++) await s.claim(token, 'basic');
  await s.claim(token, 'basic', 429);
  await s.event((await s.login('two')).token, event);
  s.advance();
  await s.event(token, event);
  await s.claim(token, 'basic');
});

test('Static allowlist, headers, body size, admin and session guards', async t => {
  const s = await setup(t);
  const home = await s.http('/');
  assert.equal(await home.text(), 'game');
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('referrer-policy'), 'no-referrer');
  for (const path of ['/..%2fpackage.json', '/..%5cpackage.json', '/server.js'])
    assert.equal((await s.http(path)).status, 404);
  await s.json('/api/session', 'a'.repeat(65537), '', 413);
  await s.json('/api/bootstrap', undefined, '', 401);
  await s.json('/admin?token=wrong', undefined, '', 403);
  await s.json('/admin/codes?kind=basic', 'TEST', '', 403);
  await s.json('/admin/export.csv', undefined, '', 403);
  const token = s.cfg.adminToken;
  assert.equal((await s.http(`/admin?token=${token}`)).status, 200);
  assert.match(await (await s.http(`/admin/export.csv?token=${token}`)).text(), /^id,/);
  s.cfg.dev = false;
  await s.json('/api/session', { dev: true, devId: 'one' }, '', 403);
});

test('Состояние первой версии переносится при загрузке', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const v1 = {
    contentVersion: 1, sceneId: 'crossing', stats: { warmth: 4, time: 0, wit: 0 }, sparks: 60,
    endings: ['warm'], secret: 2, runs: 1, lastEndingId: 'warm',
    daily: { lastDate: '2027-01-01', streak: 1, days: 1 }, referrals: 0,
  };
  s.db.prepare('UPDATE players SET state=? WHERE id=?').run(JSON.stringify(v1), 'dev:one');
  const { state } = await s.bootstrap(token);
  assert.equal(state.questId, 'tower');
  assert.equal(state.sceneId, 'crossing');
  assert.deepEqual(state.quests, { tower: { runs: 1, secret: 2, paid: [] } });
  const next = await s.event(token, { type: 'choose', choiceId: 'hares' });
  assert.equal(next.state.sceneId, 'tower');
  assert.deepEqual((await s.bootstrap(token)).state, next.state);
});
