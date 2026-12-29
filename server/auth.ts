import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { Player } from '../src/adapter/types.ts';

export function equal(a: string, b: string) {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export function verifyTelegram(data: string, token: string, now = Date.now()): Player | null {
  if (!token || !data) return null;
  const params = new URLSearchParams(data);
  if (new Set(params.keys()).size !== params.size) return null;
  const hash = params.get('hash');
  params.delete('hash');
  params.sort();
  const check = Array.from(params, ([k, v]) => `${k}=${v}`).join('\n');
  const key = createHmac('sha256', 'WebAppData').update(token).digest();
  const expected = createHmac('sha256', key).update(check).digest('hex');
  if (!hash || !equal(hash, expected)) return null;
  const date = Number(params.get('auth_date'));
  const age = Math.floor(now / 1000) - date;
  if (!Number.isSafeInteger(date) || age < 0 || age > 86400) return null;
  try {
    const user = JSON.parse(params.get('user') || 'null');
    if (!Number.isSafeInteger(user?.id) || user.id <= 0) return null;
    return { id: String(user.id), name: String(user.first_name || '') };
  } catch {
    return null;
  }
}

export function devPlayer(id: unknown): Player | null {
  if (typeof id !== 'string' && typeof id !== 'number') return null;
  return /^[\w:-]{1,100}$/.test(String(id)) ? { id: `dev:${id}`, name: 'Игрок' } : null;
}

function sign(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

export function issueSession(id: string, secret: string, now = Date.now()) {
  // 30 суток: Mini App может оставаться открытым дольше суток, а кампания длится неделю.
  const payload = `${id}.${now + 30 * 86400000}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySession(token: string, secret: string, now = Date.now()) {
  const [id, expiry, signature, extra] = token.split('.');
  if (!id || !signature || extra !== undefined || !(Number(expiry) > now)) return null;
  return equal(signature, sign(`${id}.${expiry}`, secret)) ? id : null;
}
