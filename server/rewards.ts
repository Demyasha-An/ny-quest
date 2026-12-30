import type { DatabaseSync } from 'node:sqlite';
import type { RewardState } from '../src/adapter/types.ts';
import type { Content, GameState } from '../src/core/types.ts';
import { affordable, holds, purchase } from '../src/core/index.ts';

export function isReward(content: Content, value: unknown): value is string {
  return typeof value === 'string' && content.rewards.some(reward => reward.id === value);
}

type Table = 'gifts' | 'test_claims';

function statuses(db: DatabaseSync, content: Content, id: string, state: GameState, table: Table, pool: boolean) {
  const can = new Set(affordable(content, state));
  const claimed = new Set(db.prepare(`SELECT kind FROM ${table} WHERE player=?`).all(id).map(row => String(row.kind)));
  const left = pool
    ? db.prepare(`SELECT kind, count(*) total FROM codes c WHERE NOT EXISTS(SELECT 1 FROM gifts g WHERE g.code=c.code) GROUP BY kind`).all()
    : [];
  const available = new Set(left.map(row => String(row.kind)));
  return Object.fromEntries(content.rewards.map(reward => {
    if (claimed.has(reward.id)) return [reward.id, 'claimed'];
    if (!can.has(reward.id)) return [reward.id, 'locked'];
    if (pool && !available.has(reward.id)) return [reward.id, 'empty'];
    return [reward.id, 'available'];
  })) as Record<string, RewardState>;
}

/** Состояние наград: искр хватает, код получен, пул пуст. */
export function rewards(db: DatabaseSync, content: Content, id: string, state: GameState) {
  return statuses(db, content, id, state, 'gifts', true);
}

/** Тестовый аккаунт: коды выдаются из отдельной таблицы и не трогают настоящий пул. */
export function testRewards(db: DatabaseSync, content: Content, id: string, state: GameState) {
  return statuses(db, content, id, state, 'test_claims', false);
}

// The caller holds BEGIN IMMEDIATE from reading state through inserting the gift and saving the new state.
export function claim(db: DatabaseSync, content: Content, id: string, state: GameState, rewardId: string) {
  const reward = content.rewards.find(item => item.id === rewardId);
  if (!reward) return { error: 'unknown_reward' };
  if (reward.when && !holds(content, state, reward.when)) return { error: 'reward_locked' };
  const status = rewards(db, content, id, state)[rewardId];
  if (status === 'claimed') return { error: 'already_claimed' };
  if (status === 'locked') return { error: 'not_enough_sparks' };
  if (status === 'empty') return { error: 'pool_empty' };
  const bought = purchase(content, state, rewardId);
  if (!bought.ok) return { error: bought.error };
  const row = db.prepare(`INSERT INTO gifts(player,kind,code)
    SELECT ?,kind,code FROM codes WHERE kind=? AND code NOT IN (SELECT code FROM gifts)
    LIMIT 1 RETURNING code`).get(id, rewardId);
  return row ? { code: String(row.code), state: bought.state } : { error: 'pool_empty' };
}

export function testClaim(db: DatabaseSync, content: Content, id: string, state: GameState, rewardId: string) {
  const reward = content.rewards.find(item => item.id === rewardId);
  if (!reward) return { error: 'unknown_reward' };
  if (reward.when && !holds(content, state, reward.when)) return { error: 'reward_locked' };
  const status = testRewards(db, content, id, state)[rewardId];
  if (status === 'claimed') return { error: 'already_claimed' };
  if (status === 'locked') return { error: 'not_enough_sparks' };
  const bought = purchase(content, state, rewardId);
  if (!bought.ok) return { error: bought.error };
  const code = `TEST-${rewardId.toUpperCase()}`;
  db.prepare('INSERT INTO test_claims(player,kind,code) VALUES(?,?,?)').run(id, rewardId, code);
  return { code, state: bought.state };
}
