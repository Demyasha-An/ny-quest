import type { DatabaseSync } from 'node:sqlite';
import type { Content } from '../src/core/types.ts';
import { equal } from './auth.ts';
import { transaction } from './db.ts';

export function adminAllowed(params: URLSearchParams, token: string) {
  return !!token && equal(params.get('token') || '', token);
}

export function addCodes(db: DatabaseSync, content: Content, kind: string | null, body: string) {
  const codes = body.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const prize = content.prizes.find(p => p.id === kind);
  if (!prize || !codes.length) return null;
  return transaction(db, () => {
    const insert = db.prepare('INSERT INTO codes SELECT ?,? WHERE NOT EXISTS(SELECT 1 FROM codes WHERE code=?)');
    let added = 0;
    const total = Number(db.prepare('SELECT count(*) n FROM codes WHERE kind=?').get(prize.id)!.n);
    for (const code of codes) {
      if (total + added >= prize.count) break;
      added += Number(insert.run(code, prize.id, code).changes);
    }
    return { added };
  });
}

export function adminPage(db: DatabaseSync, content: Content, hidden: string[]) {
  const ids = JSON.stringify(hidden);
  const stats = db.prepare(`SELECT count(*) players, coalesce(sum(total),0) attempts,
    coalesce(sum(json_extract(state,'$.game.total.catches')),0) rating
    FROM players LEFT JOIN attempts ON player=id
    WHERE id NOT LIKE 'dev:%' AND id NOT IN (SELECT value FROM json_each(?))`).get(ids)!;
  const points = db.prepare(`SELECT coalesce(sum(delta),0) earned,
    coalesce(sum(delta) FILTER(WHERE credited=0),0) pending FROM points_ledger
    WHERE player NOT LIKE 'dev:%' AND player NOT IN (SELECT value FROM json_each(?))`).get(ids)!;
  const days = db.prepare(`SELECT coalesce(sum(days),0) earned,
    coalesce(sum(days) FILTER(WHERE credited=0),0) pending FROM days_ledger
    WHERE player NOT LIKE 'dev:%' AND player NOT IN (SELECT value FROM json_each(?))`).get(ids)!;
  const pools = content.prizes.map(p => {
    const row = db.prepare(`SELECT (SELECT count(*) FROM codes WHERE kind=?) total,
      (SELECT count(*) FROM prizes WHERE prize=?) issued`).get(p.id, p.id)!;
    const kind = p.id.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
    return `<li>${kind}: загружено ${row.total}, лимит ${p.count}, выдано ${row.issued}</li>`;
  });
  return `<!doctype html><meta charset="utf-8"><title>Статистика</title><h1>Статистика</h1>
    Игроки: ${stats.players} · Попытки: ${stats.attempts} · Очки рейтинга: ${stats.rating}
    · Заработано дней подписки: ${days.earned} · Ожидают переноса дней: ${days.pending}
    ${points.earned ? `<p>Архив: ${points.earned} баллов d3mvpn, из них ожидают переноса: ${points.pending}</p>` : ''}
    <h2>Пулы призов</h2><ul>${pools.join('')}</ul>`;
}

function cell(value: unknown) {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function line(cells: unknown[]) {
  return cells.map(cell).join(',');
}

export function pendingPoints(db: DatabaseSync, hidden: string[]) {
  return db.prepare(`SELECT * FROM points_ledger WHERE credited=0 AND player NOT LIKE 'dev:%'
    AND player NOT IN (SELECT value FROM json_each(?)) ORDER BY id`).all(JSON.stringify(hidden));
}

export type LedgerRow = ReturnType<typeof pendingPoints>[number];

export function pendingDays(db: DatabaseSync, hidden: string[]) {
  return db.prepare(`SELECT * FROM days_ledger WHERE credited=0 AND player NOT LIKE 'dev:%'
    AND player NOT IN (SELECT value FROM json_each(?)) ORDER BY id`).all(JSON.stringify(hidden));
}

export function pointsCsv(rows: ReturnType<typeof pendingPoints>) {
  return ['id,telegramId,delta,reason,createdAt', ...rows.map(r =>
    line([r.id, r.player, r.delta, r.reason, new Date(Number(r.created)).toISOString()]))].join('\r\n') + '\r\n';
}

export function daysCsv(rows: ReturnType<typeof pendingDays>) {
  return ['id,player,days,ref,created', ...rows.map(r =>
    line([r.id, r.player, r.days, r.ref, new Date(Number(r.created)).toISOString()]))].join('\r\n') + '\r\n';
}

function markIds(db: DatabaseSync, table: 'points_ledger' | 'days_ledger', raw: string) {
  let ids: unknown;
  try { ids = JSON.parse(raw)?.ids; } catch { return null; }
  if (!Array.isArray(ids) || !ids.every(n => Number.isSafeInteger(n) && n > 0)) return null;
  const changed = db.prepare(`UPDATE ${table} SET credited=1 WHERE credited=0
    AND id IN (SELECT value FROM json_each(?))`).run(JSON.stringify(ids));
  return { marked: Number(changed.changes) };
}

export function markPoints(db: DatabaseSync, raw: string) {
  return markIds(db, 'points_ledger', raw);
}

export function markDays(db: DatabaseSync, raw: string) {
  return markIds(db, 'days_ledger', raw);
}
