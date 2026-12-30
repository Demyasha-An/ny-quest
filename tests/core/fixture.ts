import { readFileSync } from 'node:fs';
import { targetsFor } from '../../src/core/index.ts';
import type { Content } from '../../src/core/index.ts';

/** Настоящий набор из content/content.json. */
export const content: Content = JSON.parse(readFileSync('content/content.json', 'utf8'));

/** Дымоход, открытый в момент time. */
export function openChimneyAt(seed: number, time: number) {
  return targetsFor(seed, time, content.game.duration).find(target => target.open) ?? null;
}

/** Дымоход, закрытый в момент time. */
export function closedChimneyAt(seed: number, time: number) {
  return targetsFor(seed, time, content.game.duration).find(target => !target.open) ?? null;
}
