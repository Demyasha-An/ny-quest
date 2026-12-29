import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { issueSession, verifySession, verifyTelegram } from '../../server/auth.ts';

const now = Date.parse('2027-01-02T00:00:00Z');
const key = randomUUID();

function initData(age = 0, withUser = true) {
  const params = new URLSearchParams({ query_id: 'a+b', auth_date: String(now / 1000 - age) });
  if (withUser) params.set('user', JSON.stringify({ id: 123, first_name: 'Тест' }));
  const secret = createHmac('sha256', 'WebAppData').update(key).digest();
  const check = [...params.entries()].map(pair => pair.join('=')).sort().join('\n');
  params.set('hash', createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}

test('Telegram: signed, tampered, expired, missing user', () => {
  const verify = (data: string) => verifyTelegram(data, key, now);
  assert.deepEqual(verify(initData()), { id: '123', name: 'Тест' });
  assert.equal(verify(initData() + '0'), null);
  assert.equal(verify(initData(86401)), null);
  assert.equal(verify(initData(0, false)), null);
});

test('Session: signature and expiry', () => {
  const token = issueSession('123', key, now);
  const month = 30 * 86400000;
  assert.equal(verifySession(token, key, now), '123');
  assert.equal(verifySession(token, key, now + month - 1), '123');
  assert.equal(verifySession(token, key, now + month), null);
  assert.equal(verifySession(token.replace(/^123/, '456'), key, now), null);
  assert.equal(verifySession(token + 'x', key, now), null);
});
