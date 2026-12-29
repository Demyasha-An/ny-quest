import test from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseCommand } from '../../bot/index.ts';
import { api } from '../../server/api.ts';
import { config } from '../../server/config.ts';
import { openDb } from '../../server/db.ts';
import type { Content } from '../../src/core/types.ts';

const content: Content = JSON.parse(readFileSync('content/quest.json', 'utf8'));

async function setup(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'ny-ref-'));
  const db = openDb(join(dir, 'test.db'));
  const cfg = config({ DEV_MODE: '1', ADMIN_TOKEN: randomUUID(), BOT_USERNAME: 'ny_test_bot' });
  const now = Date.parse('2027-01-01T21:05:00Z');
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

  async function json(path: string, payload?: unknown, token = '', status = 200) {
    const res = await fetch(base + path, {
      method: payload === undefined ? 'GET' : 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    });
    const data = await res.json();
    assert.equal(res.status, status, `${path}: ${JSON.stringify(data)}`);
    return data;
  }
  const login = (devId: string, ref?: string) => json('/api/session', { dev: true, devId, ref });
  const event = (token: string, value: unknown, status = 200) => json('/api/event', { event: value }, token, status);
  const claim = (token: string, kind: 'basic' | 'secret', status = 409) =>
    json('/api/reward/claim', { kind }, token, status);

  async function run(token: string, choices: string[]) {
    await event(token, { type: 'start' });
    let response = await event(token, { type: 'choose', choiceId: choices[0] });
    for (const choiceId of choices.slice(1)) response = await event(token, { type: 'choose', choiceId });
    assert.equal(response.result.finished, true, JSON.stringify(response));
    return response;
  }

  return { cfg, json, login, event, claim, run };
}

test('ссылка-приглашение из bootstrap понятна боту и начисляет реферал один раз', async t => {
  const s = await setup(t);
  const host = await s.login('host');

  const invite = new URL(host.bootstrap.config.inviteUrl);
  assert.equal(`${invite.origin}${invite.pathname}`, 'https://t.me/ny_test_bot');
  const command = parseCommand(`/start ${invite.searchParams.get('start')}`);
  assert.equal(command?.action, 'start');
  assert.match(command?.ref ?? '', /^[\w-]{12}$/);

  await s.login('guest', `ref_${command!.ref}`);
  await s.login('guest', `ref_${command!.ref}`);
  const { state } = await s.json('/api/bootstrap', undefined, host.token);
  assert.equal(state.referrals, 1);
  assert.equal(state.sparks, content.referralSparks);
});

test('один игрок получает оба вида наград и не может получить повторно', async t => {
  const s = await setup(t);
  const { token } = await s.login('one');
  const paths = [
    ['wrap', 'skates', 'hares', 'marks', 'chimes'],
    ['mittens', 'tea', 'hares', 'glasses', 'sing'],
    ['alley', 'skates', 'race', 'crank', 'countdown'],
    ['wrap', 'tin', 'lanterns', 'marks', 'pop'],
    ['mittens', 'tea', 'hares', 'glasses', 'bell'],
  ];
  for (const choices of paths) await s.run(token, choices);

  const codes = `/admin/codes?token=${s.cfg.adminToken}`;
  assert.deepEqual(await s.json(`${codes}&kind=basic`, 'B-1\nB-2'), { added: 2 });
  assert.deepEqual(await s.json(`${codes}&kind=secret`, 'S-1\nS-2'), { added: 2 });

  assert.deepEqual(await s.claim(token, 'basic', 200), { code: 'B-1' });
  assert.deepEqual(await s.claim(token, 'secret', 200), { code: 'S-1' });
  assert.equal((await s.claim(token, 'basic')).error, 'already_claimed');
  assert.equal((await s.claim(token, 'secret')).error, 'already_claimed');

  const boot = await s.json('/api/bootstrap', undefined, token);
  assert.deepEqual(boot.codes, { basic: 'B-1', secret: 'S-1' });
  assert.deepEqual(boot.rewards, { basic: 'claimed', secret: 'claimed' });
  assert.equal(boot.state.endings.length, content.endings.length);
});
