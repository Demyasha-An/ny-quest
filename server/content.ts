import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateContent } from '../src/core/index.ts';
import type { Battles, Content, Quest } from '../src/core/types.ts';

export interface ContentManifest extends Omit<Content, 'quests' | 'battles'> {
  /** id квестов в порядке открытия; файлы лежат в content/quests/<id>.json. */
  quests: string[];
}

/** Читает манифест, квесты и героев битв, проверяет весь набор. */
export function loadContent(dir = 'content'): Content {
  const manifest = JSON.parse(readFileSync(join(dir, 'content.json'), 'utf8')) as ContentManifest;
  const quests = manifest.quests.map(id => JSON.parse(readFileSync(join(dir, 'quests', `${id}.json`), 'utf8')) as Quest);
  const battles = JSON.parse(readFileSync(join(dir, 'battles.json'), 'utf8')) as Battles;
  const content: Content = { ...manifest, quests, battles };
  const problems = validateContent(content);
  if (problems.length) throw new Error(`Invalid content:\n${problems.join('\n')}`);
  return content;
}
