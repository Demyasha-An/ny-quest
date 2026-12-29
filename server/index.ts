import { createBot } from '../bot/index.ts';
import { api } from './api.ts';
import { config } from './config.ts';
import { loadContent } from './content.ts';
import { openDb } from './db.ts';

const cfg = config();
const content = loadContent(cfg.contentDir);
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
