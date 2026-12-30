import type { DatabaseSync } from 'node:sqlite';
import type { Content } from '../src/core/types.ts';
import type { Leaderboard } from '../src/adapter/types.ts';
import type { Verdict } from './eligibility.ts';
import { transaction } from './db.ts';

function ranking(db: DatabaseSync, hidden: string[]) {
  // Турнир строится только по накопительному total; старые best в рейтинг не входят.
  return db.prepare(`SELECT id, name, json_extract(state,'$.game.total.catches') catches,
    json_extract(state,'$.game.total.at') at FROM players WHERE catches >= 0 AND at > 0
    AND id NOT LIKE 'dev:%' AND id NOT IN (SELECT value FROM json_each(?))
    ORDER BY catches DESC, at ASC, id ASC`).all(JSON.stringify(hidden));
}

export function leaderboard(db: DatabaseSync, hidden: string[], id: string): Leaderboard {
  const rows = ranking(db, hidden);
  const me = rows.findIndex(r => r.id === id);
  const entry = (i: number) => ({ place: i + 1, name: String(rows[i]!.name), catches: Number(rows[i]!.catches) });
  return { top: rows.slice(0, 20).map((_, i) => entry(i)), me: me < 0 ? null : entry(me), total: rows.length };
}

export function drawn(db: DatabaseSync) {
  return !!db.prepare("SELECT 1 FROM kv WHERE key='drawn'").get();
}

export async function draw(db: DatabaseSync, content: Content, hidden: string[], check: (id: string) => Promise<Verdict>) {
  const result = () => ({ drawn: true, winners: db.prepare('SELECT * FROM prizes ORDER BY place').all() });
  if (drawn(db)) return result();
  // Never hold a SQLite write lock across network requests. Validate the candidate
  // order again under BEGIN IMMEDIATE so a concurrent finish cannot change winners.
  const checked: string[] = [];
  const winners: string[] = [];
  for (const row of ranking(db, hidden)) {
    const id = String(row.id);
    const verdict = await check(id);
    if (!verdict.ok && verdict.reason === 'unavailable') return { error: 'unavailable' };
    checked.push(id);
    if (verdict.ok) winners.push(id);
    if (winners.length === 20) break;
  }
  return transaction(db, () => {
    if (drawn(db)) return result();
    const rows = ranking(db, hidden);
    if (checked.some((id, i) => rows[i]?.id !== id) || (winners.length < 20 && rows.length !== checked.length))
      return { error: 'ranking_changed' };
    const missing: { kind: string; count: number }[] = [];
    const awards: { id: string; place: number; kind: string; code: string }[] = [];
    for (const prize of content.prizes) {
      const [first, last] = prize.places;
      const players = winners.slice(first - 1, last);
      const codes = db.prepare(`SELECT code FROM codes WHERE kind=? AND code NOT IN (SELECT code FROM gifts)
        AND code NOT IN (SELECT code FROM prizes) ORDER BY rowid`).all(prize.id);
      if (players.length > codes.length) missing.push({ kind: prize.id, count: players.length - codes.length });
      else players.forEach((id, i) => awards.push({ id, place: first + i, kind: prize.id, code: String(codes[i]!.code) }));
    }
    if (missing.length) return { error: 'missing_codes', missing };
    const insert = db.prepare('INSERT INTO prizes(player,place,prize,code) VALUES(?,?,?,?)');
    for (const a of awards) insert.run(a.id, a.place, a.kind, a.code);
    db.prepare("INSERT INTO kv(key,value) VALUES('drawn','1')").run();
    return result();
  });
}
