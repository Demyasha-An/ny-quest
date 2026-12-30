import { readFileSync } from 'node:fs';
import { targetsFor } from '../../src/core/index.ts';
import type { Content } from '../../src/core/index.ts';

/** Настоящий набор из content/content.json. */
export const content: Content = JSON.parse(readFileSync('content/content.json', 'utf8'));

/** Труба без дыма и при броске, и при приземлении. */
export function openChimneyAt(seed: number, time: number) {
  const { duration, flightMs } = content.game;
  const landing = targetsFor(seed, time + flightMs / 1000, duration);
  return targetsFor(seed, time, duration).find(t => t.open && landing[t.id]!.open) ?? null;
}
