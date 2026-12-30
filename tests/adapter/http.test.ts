import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError, createApiClient } from '../../src/adapter/http.ts';
import { createServerDevAdapter } from '../../src/adapter/server-dev.ts';

test('eligibility error includes CTA URLs and reason; failed session does not set token', async () => {
  const client = createApiClient({ fetch: async () => Response.json({
    error: 'not_eligible', reason: 'channel', channelUrl: 'https://t.me/channel', cabinetUrl: 'https://cab.example',
  }, { status: 403 }) });
  await assert.rejects(client.session('data'), e => e instanceof ApiError && e.status === 403
    && e.code === 'not_eligible' && e.reason === 'channel' && e.channelUrl === 'https://t.me/channel'
    && e.cabinetUrl === 'https://cab.example');
  assert.equal(client.hasSession(), false);
});

test('server dev API authenticates once, strips server fields and retrieves leaderboard and prizes', async () => {
  const paths: string[] = [];
  const client = createApiClient({ fetch: async (url, init) => {
    paths.push(url);
    if (url === '/api/session') {
      assert.deepEqual(JSON.parse(String(init?.body)), { dev: true, devId: 'test' });
      return Response.json({ token: 'token', bootstrap: {} });
    }
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer token');
    if (url === '/api/event') assert.deepEqual(JSON.parse(String(init?.body)), { event: { type: 'roundStart' } });
    return Response.json({});
  } });
  const adapter = createServerDevAdapter(client, 'test');
  await adapter.bootstrap();
  await adapter.bootstrap();
  await adapter.send({ type: 'roundStart', seed: 1, date: '', now: 0 });
  await adapter.leaderboard();
  await adapter.prizes();
  assert.deepEqual(paths, ['/api/session', '/api/bootstrap', '/api/event', '/api/leaderboard', '/api/prizes']);
});
