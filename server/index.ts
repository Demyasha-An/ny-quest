import { readFileSync } from 'node:fs';
import { validateContent } from '../src/core/index.ts';
import type { Content } from '../src/core/types.ts';
import { createBot } from '../bot/index.ts';
import { api } from './api.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';

const cfg = config();
const content: Content = JSON.parse(readFileSync(cfg.contentPath, 'utf8'));
const problems = validateContent(content);
if (problems.length) throw new Error(`Invalid content:\n${problems.join('\n')}`);
if (cfg.days > content.daily.length) throw new Error('CAMPAIGN_DAYS exceeds number of daily gifts');
const db = openDb(cfg.dbPath);
const server = api(cfg, db, content);
server.listen(cfg.port, cfg.dev ? '127.0.0.1' : '0.0.0.0', () => {
  console.log(`Listening on port ${cfg.port}`);
  if (!cfg.botToken) return;
  const bot = createBot(db, cfg);
  void bot.run();
  async function tick() {
    try { await bot.reminders(); }
    catch { console.warn('Reminder scheduler failed'); }
    setTimeout(tick, 60000);
  }
  void tick();
});
