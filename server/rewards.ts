import type { DatabaseSync } from 'node:sqlite';
import type { RewardKind, RewardState } from '../src/adapter/types.ts';
import type { Content, GameState } from '../src/core/types.ts';
import { rewardEligibility } from '../src/core/index.ts';

export function isKind(value: unknown): value is RewardKind {
  return value === 'basic' || value === 'secret';
}

export function rewards(db: DatabaseSync, content: Content, id: string, state: GameState) {
  const eligible = rewardEligibility(content, state);
  const claimed = db.prepare('SELECT kind FROM gifts WHERE player=?').all(id);
  function status(kind: RewardKind): RewardState {
    if (claimed.some(row => row.kind === kind)) return 'claimed';
    return eligible[kind] ? 'available' : 'locked';
  }
  return { basic: status('basic'), secret: status('secret') };
}

// The caller holds BEGIN IMMEDIATE from reading state through inserting the gift.
export function claim(db: DatabaseSync, content: Content, id: string, state: GameState, kind: RewardKind) {
  const status = rewards(db, content, id, state)[kind];
  if (status === 'claimed') return { error: 'already_claimed' };
  if (status === 'locked') return { error: 'not_eligible' };
  const row = db.prepare(`INSERT INTO gifts(player,kind,code)
    SELECT ?,kind,code FROM codes WHERE kind=? AND code NOT IN (SELECT code FROM gifts)
    LIMIT 1 RETURNING code`).get(id, kind);
  return row ? { code: String(row.code) } : { error: 'pool_empty' };
}

// Тестовый аккаунт: коды выдаются из отдельной таблицы и не трогают настоящий пул.
export function testRewards(db: DatabaseSync, content: Content, id: string, state: GameState) {
  const eligible = rewardEligibility(content, state);
  const claimed = db.prepare('SELECT kind FROM test_claims WHERE player=?').all(id);
  function status(kind: RewardKind): RewardState {
    if (claimed.some(row => row.kind === kind)) return 'claimed';
    return eligible[kind] ? 'available' : 'locked';
  }
  return { basic: status('basic'), secret: status('secret') };
}

export function testClaim(db: DatabaseSync, content: Content, id: string, state: GameState, kind: RewardKind) {
  const status = testRewards(db, content, id, state)[kind];
  if (status === 'claimed') return { error: 'already_claimed' };
  if (status === 'locked') return { error: 'not_eligible' };
  const code = `TEST-${kind.toUpperCase()}`;
  db.prepare('INSERT INTO test_claims(player,kind,code) VALUES(?,?,?)').run(id, kind, code);
  return { code };
}
