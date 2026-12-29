import { readFileSync } from 'node:fs';
import type { Content } from '../../src/core/index.ts';

export const content: Content = JSON.parse(
  readFileSync(new URL('../../content/quest.json', import.meta.url), 'utf8'),
);
