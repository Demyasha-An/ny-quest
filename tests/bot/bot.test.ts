import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBot, parseCommand } from '../../bot/index.ts';
import { config } from '../../server/config.ts';
import { loadPlayer, openDb, register, transaction } from '../../server/db.ts';
import { loadContent } from '../../server/content.ts';
import { strings } from '../../bot/strings.ts';

test('бот сообщает актуальные награды и порог приглашения', () => {
  const { tapper, referral } = loadContent();
  for (const text of [strings.start, strings.reminder]) {
    assert.ok(text.includes(`шкалу шара до ${tapper.goal}`));
    assert.ok(text.includes(`${tapper.days} дня к подписке`));
    assert.doesNotMatch(text, /балл|рекорд|лучшая попытка|(?:^|\D)100 нажатий/i);
  }
  assert.ok(strings.start.includes(`${referral.minTaps} нажатий`));
  assert.ok(strings.start.includes(`+${referral.inviter} очков в рейтинг`));
  assert.ok(strings.start.includes(`+${referral.invited}`));
});

test('Parse referral commands', () => {
  assert.deepEqual(parseCommand('/start ref_xY-9_zAbC123'), { action: 'start', ref: 'xY-9_zAbC123' });
  assert.deepEqual(parseCommand('/start xY-9_zAbC123'), { action: 'start', ref: 'xY-9_zAbC123' });
  assert.deepEqual(parseCommand('/start'), { action: 'start', ref: null });
  assert.deepEqual(parseCommand('/start ny'), { action: 'start', ref: null });
  assert.deepEqual(parseCommand('/start ref_!'), { action: 'start', ref: null });
  assert.deepEqual(parseCommand('/stop'), { action: 'stop', ref: null });
  assert.equal(parseCommand('/help'), null);
  assert.equal(parseCommand('привет'), null);
});

test('Polling offset, deferred referral, launch URL, opt-out and reminder audience', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ny-bot-'));
  const db = openDb(join(dir, 'bot.db'));
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const content = loadContent();
  const login = (id: string) => transaction(db, () => register(db, content, { id, name: '' }, null, true));
  login('1');
  const ref = loadPlayer(db, '1')!.referralCode;
  const update = (id: number, text: string) => ({
    update_id: id, message: { from: { id }, chat: { id, type: 'private' }, text },
  });
  const cfg = config({ DEV_MODE: '1' });
  const sent: { chat_id: string; reply_markup?: unknown }[] = [];
  const offsets: number[] = [];
  const bot = createBot(db, cfg, async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(url).endsWith('/getUpdates')) {
      offsets.push(body.offset);
      return Response.json({ ok: true, result: body.offset ? [] : [update(2, `/start ref_${ref}`)] });
    }
    sent.push(body);
    return Response.json({ ok: true, result: {} });
  });
  await bot.poll();
  await bot.poll();
  assert.deepEqual(offsets, [0, 3]);
  assert.ok(JSON.stringify(sent[0]?.reply_markup).includes(cfg.publicUrl));
  assert.equal(loadPlayer(db, '2'), null);
  login('2');
  login('2');
  // Приглашение записано, но баллы придут только после проверки участия и minTaps нажатий.
  assert.equal(loadPlayer(db, '1')!.state.referrals, 0);
  const referral = db.prepare('SELECT guest,host,confirmed FROM referrals').get() as
    { guest: string; host: string; confirmed: number } | undefined;
  assert.deepEqual({ ...referral }, { guest: '2', host: '1', confirmed: 0 });
  await bot.handle(update(3, '/start'));
  await bot.handle(update(3, '/stop'));
  await bot.handle(update(4, '/start'));
  login('4');
  await bot.handle(update(5, '/start'));
  sent.length = 0;
  const noon = Date.parse('2027-01-02T09:00:00Z');
  await bot.reminders(() => noon - 1);
  assert.equal(sent.length, 0);
  await bot.reminders(() => noon);
  await bot.reminders(() => noon + 60000);
  assert.deepEqual(sent.map(s => s.chat_id).sort(), ['2', '4', '5']);
});

test('Кнопка отключения напоминаний выключает их, команда /stop остаётся', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ny-bot-stop-'));
  const db = openDb(join(dir, 'bot.db'));
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const cfg = config({ DEV_MODE: '1' });
  const sent: { chat_id: string; reply_markup?: unknown }[] = [];
  const answered: string[] = [];
  const bot = createBot(db, cfg, async (url, init) => {
    const body = JSON.parse(String(init?.body));
    if (String(url).endsWith('/answerCallbackQuery')) {
      answered.push(body.callback_query_id);
      return Response.json({ ok: true, result: true });
    }
    sent.push(body);
    return Response.json({ ok: true, result: {} });
  });
  const message = (id: number, text: string) => ({
    update_id: id, message: { from: { id }, chat: { id, type: 'private' }, text },
  });

  await bot.handle(message(7, '/start'));
  assert.ok(JSON.stringify(sent[0]?.reply_markup).includes('"callback_data":"stop"'));

  await bot.handle({ update_id: 8, callback_query: { id: 'q1', from: { id: 7 }, data: 'stop' } });
  assert.deepEqual(answered, ['q1']);

  sent.length = 0;
  await bot.reminders(() => Date.parse('2027-01-02T09:00:00Z'));
  assert.equal(sent.length, 0);

  await bot.handle(message(7, '/start'));
  await bot.handle(message(7, '/stop'));
  sent.length = 0;
  await bot.reminders(() => Date.parse('2027-01-02T09:00:00Z'));
  assert.equal(sent.length, 0);
});

test('Тестовые аккаунты напоминаний не получают', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'ny-bot-super-'));
  const db = openDb(join(dir, 'bot.db'));
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const cfg = config({ DEV_MODE: '1' });
  cfg.superusers = ['8'];
  const sent: string[] = [];
  const bot = createBot(db, cfg, async (_url, init) => {
    sent.push(String(JSON.parse(String(init?.body)).chat_id));
    return Response.json({ ok: true, result: {} });
  });
  const start = (id: number) => ({
    update_id: id, message: { from: { id }, chat: { id, type: 'private' }, text: '/start' },
  });

  await bot.handle(start(7));
  await bot.handle(start(8));
  sent.length = 0;
  await bot.reminders(() => Date.parse('2027-01-02T09:00:00Z'));
  assert.deepEqual(sent, ['7']);
});
