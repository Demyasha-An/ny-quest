import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { applyEvent, createInitialState, migrateState } from '../src/core/index.ts';
import type { Content, GameState } from '../src/core/types.ts';
import type { Player } from '../src/adapter/types.ts';

export function openDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS players(
      id TEXT PRIMARY KEY, name TEXT NOT NULL, ref TEXT UNIQUE NOT NULL, state TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS referrals(
      guest TEXT PRIMARY KEY REFERENCES players(id),
      host TEXT NOT NULL REFERENCES players(id), CHECK(guest<>host)
    );
    CREATE TABLE IF NOT EXISTS codes(
      code TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(code,kind)
    );
    CREATE TABLE IF NOT EXISTS gifts(
      player TEXT NOT NULL REFERENCES players(id), kind TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      PRIMARY KEY(player,kind), FOREIGN KEY(code,kind) REFERENCES codes(code,kind)
    );
    CREATE TABLE IF NOT EXISTS chats(
      id TEXT PRIMARY KEY, chat TEXT NOT NULL, pending TEXT, enabled INTEGER NOT NULL,
      last_sent TEXT
    );
    CREATE TABLE IF NOT EXISTS test_claims(
      player TEXT NOT NULL, kind TEXT NOT NULL, code TEXT NOT NULL, PRIMARY KEY(player,kind)
    );
    CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  migrateCodes(db);
  if (!db.prepare('PRAGMA table_info(referrals)').all().some(col => col.name === 'confirmed'))
    db.exec('ALTER TABLE referrals ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 1');
  db.exec(`
    CREATE TABLE IF NOT EXISTS points_ledger(
      id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL REFERENCES players(id),
      delta INTEGER NOT NULL, reason TEXT NOT NULL, ref TEXT NOT NULL, created INTEGER NOT NULL,
      credited INTEGER NOT NULL DEFAULT 0, UNIQUE(player,reason,ref)
    );
    CREATE TABLE IF NOT EXISTS prizes(
      player TEXT PRIMARY KEY REFERENCES players(id), place INTEGER UNIQUE NOT NULL,
      prize TEXT NOT NULL, code TEXT UNIQUE NOT NULL, FOREIGN KEY(code,prize) REFERENCES codes(code,kind)
    );
    CREATE TABLE IF NOT EXISTS attempts(player TEXT PRIMARY KEY REFERENCES players(id), total INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS days_ledger(
      id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL REFERENCES players(id),
      days INTEGER NOT NULL, ref TEXT NOT NULL, created INTEGER NOT NULL,
      credited INTEGER NOT NULL DEFAULT 0, UNIQUE(player,ref)
    );
    CREATE TABLE IF NOT EXISTS resets(
      player TEXT PRIMARY KEY, snapshot TEXT NOT NULL, created INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS referral_counts ON referrals(host, confirmed);
  `);
  return db;
}

/**
 * Первая версия держала в codes только два вида промокодов (basic, secret).
 * Магазин наград шире: переносим существующие коды в таблицу без этого ограничения.
 */
function migrateCodes(db: DatabaseSync) {
  const sql = String(db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='codes'").get()?.sql ?? '');
  if (!/CHECK\s*\(\s*kind\s+IN/i.test(sql)) return;
  // foreign_keys нельзя переключить внутри транзакции, поэтому выключаем до неё и включаем после.
  db.exec('PRAGMA foreign_keys=OFF');
  try {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE codes_v2(
        code TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY(code,kind)
      );
      CREATE TABLE gifts_v2(
        player TEXT NOT NULL REFERENCES players(id), kind TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
        PRIMARY KEY(player,kind), FOREIGN KEY(code,kind) REFERENCES codes_v2(code,kind)
      );
      INSERT OR IGNORE INTO codes_v2 SELECT code,kind FROM codes;
      INSERT OR IGNORE INTO gifts_v2 SELECT player,kind,code FROM gifts;
      DROP TABLE gifts;
      DROP TABLE codes;
      ALTER TABLE codes_v2 RENAME TO codes;
      ALTER TABLE gifts_v2 RENAME TO gifts;
      COMMIT;
    `);
  } catch (error) {
    db.exec('ROLLBACK');
    db.exec('PRAGMA foreign_keys=ON');
    throw error;
  }
  db.exec('PRAGMA foreign_keys=ON');
  const broken = db.prepare('PRAGMA foreign_key_check').all();
  if (broken.length) throw new Error('Broken foreign keys after codes migration');
}

export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = run();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function loadPlayer(db: DatabaseSync, id: string) {
  const row = db.prepare('SELECT * FROM players WHERE id=?').get(id);
  if (!row) return null;
  return {
    player: { id, name: String(row.name) },
    state: JSON.parse(String(row.state)) as GameState,
    referralCode: String(row.ref),
  };
}

/** Игрок с состоянием, приведённым к текущей версии контента. */
export function loadGame(db: DatabaseSync, id: string, content: Content) {
  const loaded = loadPlayer(db, id);
  return loaded ? { ...loaded, state: migrateState(content, loaded.state) } : null;
}

export function save(db: DatabaseSync, id: string, state: GameState) {
  db.prepare('UPDATE players SET state=? WHERE id=?').run(JSON.stringify(state), id);
}

// Called inside the session transaction. Starting the bot alone does not create a player.
export function register(db: DatabaseSync, content: Content, player: Player, ref: unknown, _active: boolean, allowReferral = true) {
  const { id, name } = player;
  const pending = db.prepare('SELECT pending FROM chats WHERE id=?').get(id)?.pending;
  const exists = !!loadPlayer(db, id);
  if (exists) db.prepare('UPDATE players SET name=? WHERE id=?').run(name, id);
  else {
    db.prepare('INSERT INTO players VALUES(?,?,?,?)')
      .run(id, name, randomBytes(9).toString('base64url'), JSON.stringify(createInitialState(content)));
  }
  db.prepare('UPDATE chats SET pending=NULL WHERE id=?').run(id);
  // Only the first registration can establish a referral, even before launch.
  if (exists || !allowReferral) return;
  // Telegram sends ref_<code>, while the bot stores just the 12-character code.
  const raw = pending || ref;
  if (typeof raw !== 'string') return;
  const code = /^(?:ref_)?([\w-]{12})$/.exec(raw)?.[1];
  if (!code) return;
  const host = db.prepare('SELECT id FROM players WHERE ref=? AND id<>?').get(code, id);
  if (!host) return;
  const hostId = String(host.id);
  db.prepare('INSERT INTO referrals(guest,host,confirmed) VALUES(?,?,0)').run(id, hostId);
}

export function record(db: DatabaseSync, player: string, delta: number, reason: string, ref: string, now: number) {
  db.prepare('INSERT INTO points_ledger(player,delta,reason,ref,created) VALUES(?,?,?,?,?)')
    .run(player, delta, reason, ref, now);
}

/** Дни тапалки: одна строка на игрока и дату, повтор за дату не создаётся. */
export function recordDays(db: DatabaseSync, player: string, days: number, ref: string, now: number) {
  return Number(db.prepare('INSERT INTO days_ledger(player,days,ref,created) VALUES(?,?,?,?) ON CONFLICT(player,ref) DO NOTHING')
    .run(player, days, ref, now).changes);
}

/**
 * Разовый сброс игровых полей при настоящем старте кампании. Баллы, рефералы и
 * старые состояния (snapshot) остаются: тестовое до старта не должно влиять на турнир.
 */
export function resetForCampaign(db: DatabaseSync, content: Content, now: number) {
  const fresh = createInitialState(content);
  const snapshot = db.prepare('INSERT OR REPLACE INTO resets(player,snapshot,created) VALUES(?,?,?)');
  const update = db.prepare('UPDATE players SET state=? WHERE id=?');
  for (const row of db.prepare('SELECT id,state FROM players').all()) {
    const raw = String(row.state);
    const state = migrateState(content, JSON.parse(raw));
    snapshot.run(String(row.id), raw, now);
    update.run(JSON.stringify({ ...state, streak: fresh.streak, tapper: fresh.tapper, game: fresh.game }), String(row.id));
  }
}

// Called only inside the event transaction, after strict eligibility checks outside the lock.
export function confirm(db: DatabaseSync, content: Content, host: string, guest: string, state: GameState, now: number) {
  if (state.tapper.realTaps < content.referral.minTaps) return null;
  const count = db.prepare('SELECT count(*) n FROM referrals WHERE host=? AND confirmed=1').get(host)!;
  if (Number(count.n) >= content.referral.maxFriends) return null;
  // Друг приносит рейтинг, а не баллы: новые строки points_ledger не создаются.
  const inviter = applyEvent(content, loadGame(db, host, content)!.state, { type: 'referral', now });
  const invited = applyEvent(content, state, { type: 'invited', now });
  if (!inviter.ok || !invited.ok) return null;
  const changed = db.prepare('UPDATE referrals SET confirmed=1 WHERE guest=? AND host=? AND confirmed=0').run(guest, host);
  if (!changed.changes) return null;
  save(db, host, inviter.state);
  return invited;
}
