import type { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { campaign } from '../server/config.ts';
import type { Config } from '../server/config.ts';
import { strings } from './strings.ts';

interface Update {
  update_id: number;
  message?: {
    text?: string;
    from?: { id: number };
    chat: { id: number; type: string };
  };
  callback_query?: {
    id: string;
    from: { id: number };
    data?: string;
  };
}

export function parseCommand(text: string) {
  const match = /^\/(start|stop)(?:@\w+)?(?:\s+(\S{1,64}))?$/.exec(text.trim());
  if (!match) return null;
  // Параметр запуска может быть любым (например, меткой из рассылки).
  // Реферал — только 12-символьный код, с префиксом ref_ или без него.
  const ref = match[2] ? /^(?:ref_)?([\w-]{12})$/.exec(match[2])?.[1] ?? null : null;
  return { action: match[1], ref };
}

export function createBot(db: DatabaseSync, cfg: Config, request = fetch) {
  async function telegram<T>(method: string, payload: object): Promise<T> {
    const response = await request(`https://api.telegram.org/bot${cfg.botToken}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(method === 'getUpdates' ? 40000 : 10000),
    });
    const data = await response.json() as { ok: boolean; result: T };
    if (!response.ok || !data.ok) throw new Error('Telegram request failed');
    return data.result;
  }
  function send(chat: string, text: string, keyboard = true) {
    return telegram('sendMessage', {
      chat_id: chat, text,
      reply_markup: keyboard ? {
        inline_keyboard: [
          [{ text: strings.button, web_app: { url: cfg.publicUrl } }],
          [{ text: strings.unsubscribe, callback_data: 'stop' }],
        ],
      } : undefined,
    });
  }
  async function handle(update: Update) {
    const query = update.callback_query;
    if (query?.data === 'stop' && query.from) {
      db.prepare('UPDATE chats SET enabled=0 WHERE id=?').run(String(query.from.id));
      await telegram('answerCallbackQuery', { callback_query_id: query.id, text: strings.stopped });
      return;
    }
    const msg = update.message;
    if (!msg?.from || msg.chat.type !== 'private') return;
    const command = parseCommand(msg.text || '');
    if (!command) return;
    const id = String(msg.from.id);
    const chat = String(msg.chat.id);
    if (command.action === 'stop') {
      db.prepare('UPDATE chats SET enabled=0 WHERE id=?').run(id);
      await send(chat, strings.stop, false);
    } else {
      db.prepare(`INSERT INTO chats(id,chat,pending,enabled) VALUES(?,?,?,1)
        ON CONFLICT(id) DO UPDATE SET chat=excluded.chat,
          pending=coalesce(chats.pending,excluded.pending),enabled=1`).run(id, chat, cfg.trainingOnly ? null : command.ref);
      await send(chat, cfg.trainingOnly
        ? '🎁 «Подари подарок» · Открытая тренировка\n\nБросай подарки в трубы без дыма и заполняй шкалу шара. Рейтинг тренировочный. Подписку не проверяем, дни и призы не выдаём. Прогресс не переносится в турнир.'
        : strings.start);
    }
  }
  async function reminders(clock = Date.now) {
    const { hour, today, campaignActive } = campaign(cfg, clock());
    if (!campaignActive || hour !== cfg.reminderHour) return;
    // Тестовые аккаунты напоминаний не получают.
    const skip = cfg.superusers;
    const notSuper = skip.length ? ` AND id NOT IN (${skip.map(() => '?').join(',')})` : '';
    // Reserve before sending: overlapping ticks and restarts must not duplicate a reminder.
    const reserve = db.prepare(`UPDATE chats SET last_sent=? WHERE id=? AND enabled=1
      AND (last_sent IS NULL OR last_sent<?)${notSuper} RETURNING chat`);
    const rows = db.prepare(`SELECT id FROM chats WHERE enabled=1
      AND (last_sent IS NULL OR last_sent<?)${notSuper}`).all(today, ...skip);
    for (const row of rows) {
      const current = campaign(cfg, clock());
      if (current.today !== today || current.hour !== hour) break;
      const chat = reserve.get(today, String(row.id), today, ...skip);
      if (!chat) continue;
      try { await send(String(chat.chat), strings.reminder); }
      catch { console.warn('Reminder delivery failed'); }
      await delay(50);
    }
  }
  async function poll() {
    const offset = Number(db.prepare("SELECT value FROM kv WHERE key='offset'").get()?.value || 0);
    const updates = await telegram<Update[]>('getUpdates', { offset, timeout: 30, allowed_updates: ['message', 'callback_query'] });
    for (const update of updates) {
      try { await handle(update); }
      catch { console.warn('Bot update failed'); }
      db.prepare("INSERT OR REPLACE INTO kv VALUES('offset',?)").run(String(update.update_id + 1));
    }
  }
  async function run() {
    for (;;) {
      try {
        if (!cfg.botUsername) cfg.botUsername = (await telegram<{username: string}>('getMe', {})).username;
        await poll();
      } catch {
        console.warn('Bot polling failed; retrying');
        await delay(5000);
      }
    }
  }
  return { handle, reminders, poll, run };
}
