#!/usr/bin/env node
// Один оператор и один постоянный журнал на кампанию. См. deploy/README.md.
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function origin(value, name) {
  const url = URL.parse(value);
  if (!url || ![url.origin, `${url.origin}/`].includes(value) ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error(`${name}: нужен HTTPS-адрес без пути`);
  }
  return url.origin;
}

export async function request(url, body, token, method = body ? 'POST' : 'GET') {
  const response = await fetch(url, {
    method,
    headers: {
      ...(body && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`${new URL(url).pathname}: HTTP ${response.status}`);
  return response;
}

export async function login(panel) {
  if (!process.stdin.isTTY) throw new Error('Вход возможен только в интерактивном терминале');
  // Не выводим ввод или управляющие последовательности readline в терминал.
  const output = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
  rl.on('SIGINT', () => rl.close());
  async function ask(label) {
    process.stdout.write(label);
    const answer = await rl.question('');
    process.stdout.write('\n');
    return answer;
  }
  try {
    const username = await ask('Логин администратора Rezeis (ввод скрыт): ');
    const password = await ask('Пароль: ');
    const signIn = async (totpCode) => {
      const response = await fetch(`${panel}/api/admin/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, totpCode }),
        redirect: 'error', signal: AbortSignal.timeout(20000),
      });
      const data = await response.json().catch(() => null);
      if (!totpCode && response.status === 401 && data?.message === 'totp_required') return null;
      if (!response.ok || typeof data?.accessToken !== 'string' || !data.accessToken) {
        throw new Error(`Вход в Rezeis не выполнен (${response.status})`);
      }
      return data.accessToken;
    };
    const token = await signIn() ?? await signIn(await ask('Код двухфакторной аутентификации: '));
    if (!token) throw new Error('Не указан код');
    return token;
  } finally {
    rl.close();
  }
}

// Формат сервера фиксирован: числа, код причины и ISO-время, без свободного текста.
function parseCsv(csv) {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  if (header !== 'id,telegramId,delta,reason,createdAt') throw new Error('Неожиданный заголовок CSV');
  const seen = new Set();
  return lines.map((line, i) => {
    const fields = line.split(',');
    const [rawId, telegramId, amount, reason, createdAt] = fields;
    const id = Number(rawId);
    const delta = Number(amount);
    if (fields.length !== 5 || ![rawId, telegramId, amount].every(v => /^[1-9]\d*$/.test(v)) ||
        !Number.isSafeInteger(id) || !Number.isSafeInteger(delta) || seen.has(id) ||
        !reason || !Number.isFinite(Date.parse(createdAt))) throw new Error(`Ошибка в строке CSV ${i + 2}`);
    seen.add(id);
    return { id, telegramId, delta, reason, createdAt };
  });
}

async function main() {
  const { values: args } = parseArgs({ options: {
    game: { type: 'string' }, panel: { type: 'string' },
    'dry-run': { type: 'boolean' }, 'retry-unmarked': { type: 'boolean' },
  } });
  const game = origin(args.game ?? process.env.PUBLIC_URL, 'PUBLIC_URL или --game');
  const secret = process.env.ADMIN_TOKEN;
  if (!secret) throw new Error('Не задан ADMIN_TOKEN игры');
  const admin = path => `${game}/admin/${path}?token=${encodeURIComponent(secret)}`;
  const rows = parseCsv(await (await request(admin('points.csv'))).text());
  console.log(`К переносу: ${rows.length} строк, ${rows.reduce((sum, r) => sum + r.delta, 0)} баллов.`);
  if (!rows.length) return;

  const directory = fileURLToPath(new URL('../data/', import.meta.url));
  const journal = `${directory}credit-points.db`;
  if (args['dry-run'] && !existsSync(journal)) return;
  if (!args['dry-run']) mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(journal, { readOnly: !!args['dry-run'] });
  try {
    if (!args['dry-run']) db.exec(`PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS transfers (
        game TEXT, id INTEGER, entry TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY(game,id)
      )`);
    const lookup = db.prepare('SELECT entry,state FROM transfers WHERE game=? AND id=?');
    const pending = new Set();
    for (const row of rows) {
      const old = lookup.get(game, row.id);
      if (!old) continue;
      if (old.entry !== JSON.stringify(row)) throw new Error(`Строка #${row.id} изменилась, проверьте реестр`);
      console.error(`#${row.id} → ${row.telegramId} +${row.delta}: ${old.state === 'sending' ? 'исход запроса неизвестен' : 'уже отправлено в Rezeis'}, нет отметки в выгрузке`);
      pending.add(row.id);
    }
    if (args['dry-run']) return;
    if (pending.size && !args['retry-unmarked']) {
      throw new Error('Сверьте операции по номеру строки. Уже зачисленные отметьте в игре. Для остальных — --retry-unmarked.');
    }
    const panel = origin(args.panel ?? process.env.REZEIS_ORIGIN, 'REZEIS_ORIGIN или --panel');
    const token = await login(panel);
    const reserve = db.prepare("INSERT INTO transfers VALUES(?,?,?,'sending')");
    const update = db.prepare('UPDATE transfers SET state=? WHERE game=? AND id=?');
    for (const row of rows) {
      const { id, telegramId, delta, reason } = row;
      // Фиксация ДО запроса: даже обрыв соединения не разрешает автоматический повтор.
      if (pending.has(id)) update.run('sending', game, id);
      else reserve.run(game, id, JSON.stringify(row));
      try {
        await request(`${panel}/api/admin/users/${telegramId}/points`, {
          delta, reason: 'PROMOTION', note: `ny-quest #${id}: ${reason} (${row.createdAt})`,
        }, token);
        update.run('sent', game, id);
        console.log(`#${id} → ${telegramId} +${delta}: отправлено в Rezeis`);
        const result = await (await request(admin('points/mark'), { ids: [id] })).json();
        if (result.marked !== 1) throw new Error('Игра не подтвердила отметку');
      } catch (error) {
        console.error(`Остановка на #${id}. Перед повтором сверьте операцию в Rezeis.`);
        throw error;
      }
    }
  } finally {
    db.close();
  }
}

if (import.meta.main) main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
