import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../../server/config.ts';
import { createSubscriptionReader, subscription } from '../../server/rezeis.ts';

const cfg = config({
  DEV_MODE: '1', REZEIS_ORIGIN: 'https://panel.example.org/',
  REZEIS_API_KEY: 'test-only', REZEIS_DEV_TELEGRAM_ID: '12345',
});

test('Rezeis: only an HTTPS origin can receive credentials', () => {
  for (const origin of ['http://panel.example.org', 'https://name@panel.example.org', 'https://example.org/api', 'https://example.org/?test']) {
    assert.throws(() => config({ DEV_MODE: '1', REZEIS_ORIGIN: origin }));
  }
});

test('Rezeis: no external request for an unbound identity or missing key', async () => {
  let requests = 0;
  const request = async () => { requests++; return Response.json({}); };
  for (const id of ['dev:12345', 'dev:local', '../users', 'dev:multi:1', '0']) {
    assert.deepEqual(await subscription(cfg, id, request), { status: 'disabled' });
  }
  assert.deepEqual(await subscription(config({ DEV_MODE: '1' }), '12345', request), { status: 'disabled' });
  assert.equal(requests, 0);
});

test('Rezeis: protocol errors and network failures never propagate details to the game', async () => {
  let calls = 0;
  for (const request of [
    async () => { throw new Error('test-only'); },
    async () => Response.json({ message: 'test-only' }, { status: 403 }),
    async () => Response.json({ data: { unknown: 'test-only' } }),
    async () => new Response('<html>error</html>'),
  ]) {
    assert.deepEqual(await subscription(cfg, '12345', () => { calls++; return request(); }), { status: 'unavailable' });
  }
  assert.equal(calls, 4);
});

test('Rezeis: fixed dev binding, GET only, no redirect or sensitive data in response', async () => {
  let call: { url: string; init: RequestInit } | undefined;
  const result = await subscription(cfg, 'dev:multi', async (url, init) => {
    call = { url, init };
    return Response.json({ status: 'LIMITED', isTrial: false, startedAt: null, expiresAt: null, url: 'private', configUrl: 'private' });
  });
  assert.equal(call?.url, 'https://panel.example.org/api/internal/user/subscription?telegramId=12345');
  assert.equal(call?.init.method, 'GET');
  assert.equal(call?.init.redirect, 'error');
  assert.equal(new Headers(call?.init.headers).get('authorization'), 'Bearer test-only');
  assert.deepEqual(result, { status: 'active', trial: false, expiresAt: null });
});

test('Rezeis: bounds on start and expiry, absent subscription, verified numeric identity', async () => {
  const past = '2020-01-01T00:00:00.000Z';
  const future = '2099-01-01T00:00:00.000Z';
  for (const [status, startedAt, expiresAt, expected] of [
    ['ACTIVE', past, future, 'active'], ['ACTIVE', future, null, 'inactive'],
    ['LIMITED', null, past, 'inactive'], ['EXPIRED', past, future, 'inactive'],
  ] as const) {
    let path = '';
    const result = await subscription(cfg, '456', async url => {
      path = url;
      return Response.json({ status, isTrial: false, startedAt, expiresAt });
    });
    assert.ok(path.endsWith('?telegramId=456'));
    assert.deepEqual(result, { status: expected, trial: false, expiresAt });
  }
  for (const res of [Response.json(null), new Response(''), new Response(null, { status: 404 })])
    assert.deepEqual(await subscription(cfg, '456', async () => res), { status: 'missing' });
});

test('Rezeis: reader caches verdicts for a minute, retries failures, production fails closed', async () => {
  let calls = 0;
  let now = 0;
  const request = async () => { calls += 1; return Response.json({ status: 'ACTIVE', isTrial: false, startedAt: null, expiresAt: null }); };
  const reader = createSubscriptionReader(cfg, request, () => now);
  assert.equal(reader.enforced, true);
  assert.equal((await reader.read('12345')).status, 'active');
  await reader.read('12345');
  assert.equal(calls, 1);
  now += 60_001;
  await reader.read('12345');
  assert.equal(calls, 2);
  const failing = createSubscriptionReader(cfg, async () => { throw new Error('panel down'); }, () => now);
  assert.equal((await failing.read('12345')).status, 'unavailable');
  assert.equal((await failing.read('12345')).status, 'unavailable');
  const prod = createSubscriptionReader(config({
    PUBLIC_URL: 'https://game.example.org', CABINET_URL: 'https://cabinet.example.org',
    BOT_TOKEN: 'token', SESSION_SECRET: 'secret', ADMIN_TOKEN: 'admin',
  }));
  assert.equal(prod.enforced, true);
  assert.equal((await prod.read('12345')).status, 'disabled');
  assert.equal(createSubscriptionReader(config({ DEV_MODE: '1' })).enforced, false);
});
