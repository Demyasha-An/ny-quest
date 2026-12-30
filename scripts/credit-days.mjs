#!/usr/bin/env node
// Запускать только на машине администратора. См. docs/credit-days.md.
import { parseArgs } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { login, origin, request } from './credit-points.mjs';

export function parseDays(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== 'id,player,days,ref,created') throw new Error('Проверьте заголовок days.csv');
  const seen = new Set();
  return lines.map(line => {
    const [key, player, amount, ref, created, ...extra] = line.split(',');
    const id = Number(key);
    if (extra.length || !/^[1-9]\d*$/.test(key) || !Number.isSafeInteger(id) ||
        !/^[1-9]\d*$/.test(player) || amount !== '3' || !/^\d{4}-\d\d-\d\d$/.test(ref) ||
        !created || seen.has(id) || seen.has(`${player}:${ref}`)) throw new Error('Неверная или повторная строка days.csv');
    seen.add(id);
    seen.add(`${player}:${ref}`);
    return { id, player, days: Number(amount), ref };
  });
}

function choose(user, player) {
  if (String(user.telegramId) !== player) throw new Error('Не совпадает Telegram ID');
  const subs = user.subscriptions.filter(s => ['ACTIVE', 'LIMITED'].includes(s.status) &&
    s.isTrial === false && Date.parse(s.expiresAt) > Date.now());
  if (subs.length !== 1 || !subs[0].remnawaveId || !/^[\w-]+$/.test(subs[0].id ?? ''))
    throw new Error('Нужна ручная проверка подписки и привязки Remnawave');
  return subs[0];
}

export async function transfer(db, row, { game, read, extend, mark }) {
  db.exec(`PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS days (
      game TEXT, id INTEGER, player TEXT, ref TEXT, subscription TEXT, before TEXT, expected TEXT,
      state TEXT, PRIMARY KEY(game,id), UNIQUE(game,player,ref)
    )`);
  const { player, id, days, ref } = row;
  const old = db.prepare('SELECT * FROM days WHERE game=? AND id=?').get(game, id);
  if (old) {
    if (old.player !== player || old.ref !== ref || old.state !== 'verified')
      throw new Error('Не повторяйте PATCH: проверьте журнал и срок в Rezeis');
  } else {
    const sub = choose(await read(player), player);
    const expected = new Date(Date.parse(sub.expiresAt) + days * 86400000).toISOString();
    const fresh = choose(await read(player), player);
    if (fresh.id !== sub.id || fresh.expiresAt !== sub.expiresAt) throw new Error('Подписка изменилась');
    // Сбой после резервирования никогда не приводит к автоматическому повтору PATCH.
    db.prepare("INSERT INTO days VALUES(?,?,?,?,?,?,?,'sending')")
      .run(game, id, player, ref, sub.id, sub.expiresAt, expected);
    const update = await extend(sub.id, days);
    const after = choose(await read(player), player);
    if (update.remnawaveLinkRequired || [update, after].some(s =>
      s.id !== sub.id || Date.parse(s.expiresAt) !== Date.parse(expected)))
      throw new Error('Не подтверждён новый срок, проверьте Rezeis вручную');
    db.prepare("UPDATE days SET state='verified' WHERE game=? AND id=?").run(game,id);
    if (update.syncPending) console.warn(`#${id}: ожидается синхронизация Remnawave`);
  }
  if ((await mark(id)).marked !== 1) throw new Error('Не подтверждена отметка игры');
}

async function main() {
  const { values } = parseArgs({ options: { apply: { type:'boolean' }, 'dry-run': { type:'boolean' } } });
  if (values.apply && values['dry-run']) throw new Error('Выберите один режим');
  const game = origin(process.env.PUBLIC_URL, 'PUBLIC_URL');
  if (!process.env.ADMIN_TOKEN) throw new Error('Нужен ADMIN_TOKEN');
  const admin = path => `${game}/admin/days${path}?token=${encodeURIComponent(process.env.ADMIN_TOKEN)}`;
  const rows = parseDays(await (await request(admin('.csv'))).text());
  console.log(`К переносу: ${rows.length} наград, ${rows.reduce((n,r) => n+r.days,0)} дн.`);
  if (!rows.length || !values.apply) return;
  const panel = origin(process.env.REZEIS_ORIGIN, 'REZEIS_ORIGIN');
  const token = await login(panel);
  const users = `${panel}/api/admin/users`;
  mkdirSync(new URL('../data/',import.meta.url), { recursive:true, mode:0o700 });
  const db = new DatabaseSync(new URL('../data/credit-days.db',import.meta.url));
  try {
    for (const row of rows) {
      console.log(`Строка #${row.id}, дата ${row.ref}`);
      await transfer(db, row, {
        game,
        read: async player => (await request(`${users}/${player}`, undefined, token)).json(),
        extend: async (id,expireDays) =>
          (await request(`${users}/subscriptions/${id}`, { expireDays }, token, 'PATCH')).json(),
        mark: async id => (await request(admin('/mark'), { ids:[id] })).json(),
      });
    }
  } finally { db.close(); }
}

if (import.meta.main) main().catch(error => { console.error(error.message); process.exitCode = 1; });
