#!/usr/bin/env node
// Проверяет один файл квеста: структура, тексты, маршруты, достижимость концовок.
//   node scripts/check-quest.mjs content/quests/<id>.json
// Квест проверяется отдельно от остальных; повторы id концовок между квестами
// ловит полная проверка всего набора (loadContent при старте сервера и npm test).

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { validateContent } from '../src/core/index.ts';

const file = process.argv[2];
if (!file) {
  console.error('Укажите файл квеста: node scripts/check-quest.mjs content/quests/<id>.json');
  process.exit(2);
}

let quest;
let manifest;
try {
  quest = JSON.parse(readFileSync(file, 'utf8'));
  manifest = JSON.parse(readFileSync('content/content.json', 'utf8'));
} catch (error) {
  console.error(`Не удалось прочитать ${file}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

if (quest?.id !== basename(file, '.json')) {
  console.error(`id квеста "${quest?.id}" должен совпадать с именем файла "${basename(file, '.json')}"`);
  process.exit(1);
}

const problems = validateContent({ ...manifest, quests: [quest] });
if (problems.length) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

const endings = quest.endings.length;
const scenes = quest.scenes.length;
const chain = quest.scenes.flatMap(scene => scene.choices).filter(choice => choice.secretStep !== undefined).length;
console.log(`ok: ${quest.id} — сцен ${scenes}, концовок ${endings}, шагов секретной цепочки ${chain}`);
