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
      code TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('basic','secret')),
      UNIQUE(code,kind)
    );
    CREATE TABLE IF NOT EXISTS gifts(
      player TEXT REFERENCES players(id), kind TEXT NOT NULL, code TEXT UNIQUE NOT NULL,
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
  return db;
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
export function register(db: DatabaseSync, content: Content, player: Player, ref: unknown, active: boolean) {
  const { id, name } = player;
  const pending = db.prepare('SELECT pending FROM chats WHERE id=?').get(id)?.pending;
  db.prepare('UPDATE chats SET pending=NULL WHERE id=?').run(id);
  if (loadPlayer(db, id)) {
    db.prepare('UPDATE players SET name=? WHERE id=?').run(name, id);
    return;
  }
  db.prepare('INSERT INTO players VALUES(?,?,?,?)')
    .run(id, name, randomBytes(9).toString('base64url'), JSON.stringify(createInitialState(content)));
  // Telegram sends ref_<code>, while the bot stores just the 12-character code.
  const raw = pending || ref;
  if (!active || typeof raw !== 'string') return;
  const code = /^(?:ref_)?([\w-]{12})$/.exec(raw)?.[1];
  if (!code) return;
  const host = db.prepare('SELECT id FROM players WHERE ref=? AND id<>?').get(code, id);
  if (!host) return;
  const hostId = String(host.id);
  const result = applyEvent(content, loadGame(db, hostId, content)!.state, { type: 'referral' });
  if (!result.ok) throw new Error('Referral failed');
  db.prepare('INSERT INTO referrals VALUES(?,?)').run(id, hostId);
  save(db, hostId, result.state);
}
