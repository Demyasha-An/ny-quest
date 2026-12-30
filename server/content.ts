import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateContent } from '../src/core/index.ts';
import type { Content } from '../src/core/types.ts';

export function loadContent(dir = 'content'): Content {
  const content: Content = JSON.parse(readFileSync(join(dir, 'content.json'), 'utf8'));
  const problems = validateContent(content);
  if (problems.length) throw new Error(`Invalid content:\n${problems.join('\n')}`);
  return content;
}
