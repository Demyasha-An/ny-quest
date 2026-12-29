import type { Content, GameState } from './types.ts';

export function createInitialState(content: Content): GameState {
  return {
    contentVersion: content.version,
    sceneId: null,
    stats: { warmth: 0, time: 0, wit: 0 },
    sparks: 0,
    endings: [],
    secret: 0,
    runs: 0,
    lastEndingId: null,
    daily: { lastDate: null, streak: 0, days: 0 },
    referrals: 0,
  };
}
