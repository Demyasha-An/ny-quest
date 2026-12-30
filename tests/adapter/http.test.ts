import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApiClient } from '../../src/adapter/http.ts';
import type { FetchLike } from '../../src/adapter/http.ts';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | null;
}

function recorder(handler: (call: Call) => Response): { fetch: FetchLike; calls: Call[] } {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const call: Call = {
      url,
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? init.body : null,
    };
    calls.push(call);
    return handler(call);
  };
  return { fetch, calls };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

test('session отправляет initData и сохраняет токен для следующих запросов', async () => {
  const { fetch, calls } = recorder((call) =>
    call.url === '/api/session'
      ? json({ token: 't1', bootstrap: { player: { id: '1', name: 'A' } } })
      : json({ state: {}, result: {}, rewards: {} }),
  );
  const api = createApiClient({ fetch });
  assert.equal(api.hasSession(), false);

  const session = await api.session('init-data');
  assert.equal(api.hasSession(), true);
  assert.equal(session.token, 't1');
  assert.equal(calls[0]?.method, 'POST');
  assert.equal(calls[0]?.headers['Content-Type'], 'application/json');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), { initData: 'init-data' });
  assert.equal(calls[0]?.headers['Authorization'], undefined);

  await api.send({ type: 'start', questId: 'tower' });
  assert.equal(calls[1]?.url, '/api/event');
  assert.equal(calls[1]?.headers['Authorization'], 'Bearer t1');
  assert.deepEqual(JSON.parse(calls[1]?.body ?? '{}'), { event: { type: 'start', questId: 'tower' } });
});

test('профиль передаёт только сессию игры, без идентификатора пользователя', async () => {
  const { fetch, calls } = recorder(call => call.url === '/api/session'
    ? json({ token: 't', bootstrap: {} }) : json({ status: 'active', expiresAt: null }));
  const api = createApiClient({ fetch });
  await api.sessionDev('multi');
  assert.equal((await api.subscription()).status, 'active');
  assert.deepEqual(calls[1], {
    url: '/api/subscription', method: 'GET', headers: { Authorization: 'Bearer t' }, body: null,
  });
});

test('session передаёт реферал, если он есть', async () => {
  const { fetch, calls } = recorder(() => json({ token: 't', bootstrap: {} }));
  await createApiClient({ fetch }).session('init', 'ref_ABC');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), { initData: 'init', ref: 'ref_ABC' });
});

test('sessionDev отправляет dev-сессию и сохраняет токен', async () => {
  const { fetch, calls } = recorder((call) =>
    call.url === '/api/session' ? json({ token: 'dev-token', bootstrap: {} }) : json({ state: {}, result: {}, rewards: {} }),
  );
  const api = createApiClient({ fetch });

  const session = await api.sessionDev('local');
  assert.equal(session.token, 'dev-token');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), { dev: true, devId: 'local' });

  await api.send({ type: 'start', questId: 'tower' });
  assert.equal(calls[1]?.headers['Authorization'], 'Bearer dev-token');
});

test('claim разбирает ошибку 409 в код', async () => {
  const { fetch, calls } = recorder(() => json({ error: 'pool_empty' }, 409));
  const api = createApiClient({ fetch });
  await assert.rejects(api.claim('basic'), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 409);
    assert.equal(error.code, 'pool_empty');
    return true;
  });
  assert.equal(calls[0]?.url, '/api/reward/claim');
  assert.equal(calls[0]?.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0]?.body ?? '{}'), { reward: 'basic' });
});

test('ошибка без понятного тела получает код по статусу', async () => {
  const { fetch } = recorder(() => new Response('<html>oops</html>', { status: 500 }));
  const api = createApiClient({ fetch });
  await assert.rejects(api.bootstrap(), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 500);
    assert.equal(error.code, 'http_500');
    return true;
  });
});

test('сетевой сбой превращается в ApiError network', async () => {
  const fetch: FetchLike = async () => {
    throw new TypeError('failed to fetch');
  };
  await assert.rejects(createApiClient({ fetch }).bootstrap(), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 0);
    assert.equal(error.code, 'network');
    return true;
  });
});

test('базовый адрес склеивается без двойного слеша', async () => {
  const { fetch, calls } = recorder(() => json({ ok: true }));
  await createApiClient({ fetch, baseUrl: 'https://ny.example.com/' }).bootstrap();
  assert.equal(calls[0]?.url, 'https://ny.example.com/api/bootstrap');
});
