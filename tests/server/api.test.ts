import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { api } from '../../server/api.ts';
import { config } from '../../server/config.ts';
import { openDb } from '../../server/db.ts';
import { availableChoices } from '../../src/core/index.ts';
import type { Content } from '../../src/core/types.ts';

const content: Content = JSON.parse(readFileSync('content/quest.json', 'utf8'));
async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ny-http-'));
  writeFileSync(join(dir, 'index.html'), 'game');
  writeFileSync(join(dir, 'server.js'), 'private');
  const db = openDb(join(dir, 'test.db'));
  const cfg = config({ DEV_MODE: '1', ADMIN_TOKEN: randomUUID(), BOT_USERNAME: 'ny_test_bot' });
  let now = Date.parse('2027-01-01T21:05:00Z');
  const server = api(cfg, db, content, dir, () => now);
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
  const event = (token: string, event: unknown, status = 200) => json('/api/event', { event }, token, status);
  const claim = (token: string, status = 409) => json('/api/reward/claim', { kind: 'basic' }, token, status);
  async function play(token: string) {
    let response = await event(token, { type: 'start' });
    for (let n = 0; n < content.scenes.length; n++) {
      const choiceId = availableChoices(content, response.state)[0]!.id;
      response = await event(token, { type: 'choose', choiceId });
    }
    assert.equal(response.result.finished, true);
    return response.state;
  }
  return { cfg, http, json, login, bootstrap, event, claim, play, advance: () => { now += 60000; } };
}

test('HTTP session, full run and persisted progress', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const state = await s.play(token);
  assert.equal(state.endings.length, 1);
  assert.deepEqual((await s.bootstrap(token)).state, state);
  assert.deepEqual((await s.login('one')).bootstrap.state, state);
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

test('Gift issuance, empty pool and private codes on both bootstrap routes', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  assert.equal((await s.claim(token)).error, 'not_eligible');
  await s.play(token);
  const path = `/admin/codes?token=${s.cfg.adminToken}&kind=basic`;
  assert.deepEqual(await s.json(path, 'TEST-A\nTEST-A\n'), { added: 1 });
  assert.deepEqual(await s.claim(token, 200), { code: 'TEST-A' });
  assert.equal((await s.claim(token)).error, 'already_claimed');
  const expected = { basic: 'TEST-A' };
  assert.deepEqual((await s.bootstrap(token)).codes, expected);
  assert.deepEqual((await s.login('one')).bootstrap.codes, expected);
  const other = await s.login('two');
  assert.deepEqual(other.bootstrap.codes, {});
  await s.play(other.token);
  assert.equal((await s.claim(other.token)).error, 'pool_empty');
  assert.deepEqual((await s.bootstrap(other.token)).codes, {});
});

test('Referral only on first registration, never self or client event', async t => {
  const s = await setup(t);
  const host = await s.login('host');
  const ref = new URL(host.bootstrap.config.inviteUrl).searchParams.get('start')!.replace(/^ref_/, '');
  await s.login('host', ref);
  await s.login('existing');
  await s.login('existing', ref);
  assert.equal((await s.bootstrap(host.token)).state.referrals, 0);
  await s.login('guest', `ref_${ref}`);
  await s.login('guest', ref);
  await s.event(host.token, { type: 'referral' }, 400);
  const { state } = await s.bootstrap(host.token);
  assert.equal(state.referrals, 1);
  assert.equal(state.sparks, content.referralSparks);
});

test('Inactive campaign blocks events and codes', async t => {
  const s = await setup(t);
  s.cfg.days = 1;
  const { token, bootstrap } = await s.login('one');
  assert.equal(bootstrap.config.day, 0);
  assert.equal((await s.event(token, { type: 'start' }, 400)).error, 'campaign_over');
  assert.equal((await s.claim(token)).error, 'campaign_over');
});

test('До старта кампании события закрыты, конфиг содержит дату старта', async t => {
  const s = await setup(t);
  s.cfg.start = '2027-01-03';
  const { token, bootstrap } = await s.login('one');
  assert.equal(bootstrap.config.campaignActive, false);
  assert.equal(bootstrap.config.startDate, '2027-01-03');
  assert.equal(bootstrap.config.day, 0);
  assert.equal((await s.event(token, { type: 'start' }, 400)).error, 'campaign_over');
});

test('Тестовый аккаунт играет до старта, получает тестовые коды и не трогает пул', async t => {
  const s = await setup(t);
  s.cfg.start = '2027-01-03';
  s.cfg.superusers = ['dev:boss'];
  const codes = `/admin/codes?token=${s.cfg.adminToken}`;
  await s.json(`${codes}&kind=basic`, 'REAL-1');
  await s.json(`${codes}&kind=secret`, 'REAL-S1');

  const boss = await s.login('boss');
  assert.equal(boss.bootstrap.player.superuser, true);
  assert.equal(boss.bootstrap.config.campaignActive, true);
  assert.equal(boss.bootstrap.config.day, 1);

  const paths = [
    ['wrap', 'skates', 'hares', 'marks', 'chimes'],
    ['mittens', 'tea', 'hares', 'glasses', 'sing'],
    ['alley', 'skates', 'race', 'crank', 'countdown'],
    ['wrap', 'tin', 'lanterns', 'marks', 'pop'],
    ['mittens', 'tea', 'hares', 'glasses', 'bell'],
  ];
  for (const choices of paths) {
    await s.event(boss.token, { type: 'start' });
    for (const choiceId of choices) await s.event(boss.token, { type: 'choose', choiceId });
  }
  s.advance();
  assert.equal((await s.event(boss.token, { type: 'claimDaily' })).result.gift.day, 1);

  assert.deepEqual(await s.json('/api/reward/claim', { kind: 'basic' }, boss.token, 200), { code: 'TEST-BASIC' });
  assert.deepEqual(await s.json('/api/reward/claim', { kind: 'secret' }, boss.token, 200), { code: 'TEST-SECRET' });
  assert.equal((await s.json('/api/reward/claim', { kind: 'basic' }, boss.token, 409)).error, 'already_claimed');
  assert.deepEqual((await s.bootstrap(boss.token)).codes, { basic: 'TEST-BASIC', secret: 'TEST-SECRET' });

  const page = await (await s.http(`/admin?token=${s.cfg.adminToken}`)).text();
  assert.match(page, /basic: выдано 0 из 1/);
  assert.match(page, /secret: выдано 0 из 1/);
  assert.match(page, /Игроков: 0/);
  const csv = await (await s.http(`/admin/export.csv?token=${s.cfg.adminToken}`)).text();
  assert.equal(csv.trim(), 'id,sparks,runs,endings,referrals,basic,secret');

  const other = await s.login('one');
  assert.equal(other.bootstrap.player.superuser, undefined);
  assert.equal((await s.event(other.token, { type: 'start' }, 400)).error, 'campaign_over');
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
  const event = { type: 'start' };
  for (let i = 0; i < 30; i++) await s.event(token, event);
  await s.event(token, event, 429);
  for (let i = 0; i < 10; i++) await s.claim(token);
  await s.claim(token, 429);
  await s.event((await s.login('two')).token, event);
  s.advance();
  await s.event(token, event);
  await s.claim(token);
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
