import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb } from '../../server/db.ts';

function legacyDb(file: string) {
  const db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE players(id TEXT PRIMARY KEY, name TEXT NOT NULL, ref TEXT UNIQUE NOT NULL, state TEXT NOT NULL);
    CREATE TABLE codes(code TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('basic','secret')), UNIQUE(code,kind));
    CREATE TABLE gifts(player TEXT REFERENCES players(id), kind TEXT NOT NULL, code TEXT UNIQUE NOT NULL,
      PRIMARY KEY(player,kind), FOREIGN KEY(code,kind) REFERENCES codes(code,kind));
  `);
  db.prepare('INSERT INTO players VALUES(?,?,?,?)').run('1', 'Игрок', 'ref-code-0001', '{}');
  db.prepare('INSERT INTO codes VALUES(?,?)').run('NY-OLD', 'basic');
  db.prepare('INSERT INTO codes VALUES(?,?)').run('NY-SEC', 'secret');
  db.prepare('INSERT INTO gifts VALUES(?,?,?)').run('1', 'basic', 'NY-OLD');
  db.close();
}

/** Строки node:sqlite — объекты без прототипа, приводим к обычным для сравнения. */
const rows = (db: DatabaseSync, sql: string) => db.prepare(sql).all().map(row => ({ ...row }));
const count = (db: DatabaseSync, table: string) => Number(db.prepare(`SELECT count(*) n FROM ${table}`).get()!.n);

test('миграция codes и gifts со старой схемы сохраняет коды и выдачи', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ny-db-'));
  const file = join(dir, 'quest.db');
  legacyDb(file);

  const db = openDb(file);
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  assert.deepEqual(rows(db, 'SELECT code,kind FROM codes ORDER BY code'), [
    { code: 'NY-OLD', kind: 'basic' },
    { code: 'NY-SEC', kind: 'secret' },
  ]);
  assert.deepEqual(rows(db, 'SELECT player,kind,code FROM gifts'), [
    { player: '1', kind: 'basic', code: 'NY-OLD' },
  ]);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.equal(Number(db.prepare('PRAGMA foreign_keys').get()!.foreign_keys), 1);
  // Новые виды наград доступны, повтор кода внутри вида игнорируется.
  const insert = db.prepare('INSERT INTO codes VALUES(?,?) ON CONFLICT(code,kind) DO NOTHING');
  assert.equal(Number(insert.run('NY-NEW', 'quarter').changes), 1);
  assert.equal(Number(insert.run('NY-NEW', 'quarter').changes), 0);
  assert.equal(count(db, 'codes'), 3);
  assert.equal(count(db, 'players'), 1);
});

test('повторное открытие базы не запускает миграцию второй раз', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ny-db-'));
  const file = join(dir, 'quest.db');
  legacyDb(file);

  const first = openDb(file);
  first.prepare('INSERT INTO codes VALUES(?,?)').run('NY-NEW', 'quarter');
  first.close();

  const second = openDb(file);
  t.after(() => {
    second.close();
    rmSync(dir, { recursive: true, force: true });
  });
  assert.equal(count(second, 'codes'), 3);
  assert.equal(count(second, 'gifts'), 1);
  assert.deepEqual(second.prepare('PRAGMA foreign_key_check').all(), []);
});
