#!/usr/bin/env node
// Создаёт в панели Rezeis пул уникальных промокодов через административный API.
// Логин и пароль администратора запрашиваются на месте и нигде не сохраняются.
//
// Примеры:
//   node scripts/promo-pool.mjs --panel https://panel.example.com --prefix NY27 --count 300 --type PURCHASE_DISCOUNT --value 20 --expires 2027-01-15
//   node scripts/promo-pool.mjs --panel https://panel.example.com --prefix NY27D --count 150 --type DURATION --value 1
//
// Типы соответствуют промокодам панели: DURATION (дни), TRAFFIC (ГБ),
// DEVICES (устройства), PURCHASE_DISCOUNT и PERSONAL_DISCOUNT (процент скидки).
// Для скидок --value можно не указывать: берётся --percent.
//
// Готовые коды пишутся в файл, по одному на строку. Загрузите его в админке игры
// под тем же id награды, для которой пул создан.

import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const TYPES = ['DURATION', 'TRAFFIC', 'DEVICES', 'SUBSCRIPTION', 'PURCHASE_DISCOUNT', 'PERSONAL_DISCOUNT'];
const DISCOUNTS = ['PURCHASE_DISCOUNT', 'PERSONAL_DISCOUNT'];

const panel = arg('panel', '').replace(/\/+$/, '');
const prefix = arg('prefix', 'NY');
const count = Number(arg('count', '100'));
const type = arg('type', 'PURCHASE_DISCOUNT');
const isDiscount = DISCOUNTS.includes(type);
const value = Number(arg('value', isDiscount ? arg('percent', '20') : '0'));
const expires = arg('expires', '');
const out = arg('out', `promo-${prefix.toLowerCase()}.txt`);

if (!panel || !Number.isInteger(count) || count < 1) {
  console.error('Нужны --panel и --count (целое больше нуля).');
  process.exit(2);
}
if (!TYPES.includes(type)) {
  console.error(`--type должен быть одним из: ${TYPES.join(', ')}`);
  process.exit(2);
}
if (type === 'SUBSCRIPTION') {
  console.error('SUBSCRIPTION требует снимок тарифа панели — создайте такие коды вручную.');
  process.exit(2);
}
if (!Number.isInteger(value) || value < 1 || (isDiscount && value > 100)) {
  console.error(isDiscount ? '--value (или --percent): целое от 1 до 100' : '--value: целое больше нуля');
  process.exit(2);
}
if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
  console.error('--expires должен быть в формате YYYY-MM-DD');
  process.exit(2);
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function askHidden(question) {
  const stdin = process.stdin;
  if (!stdin.isTTY) return ask(question);
  process.stdout.write(question);
  const wasRaw = stdin.isRaw ?? false;
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve) => {
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.off('data', onData);
          stdin.setRawMode(wasRaw);
          stdin.pause();
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') process.exit(130);
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeCode() {
  let tail = '';
  for (const byte of randomBytes(8)) tail += alphabet[byte % alphabet.length];
  return `${prefix}-${tail}`;
}

async function login(username, password, totpCode) {
  const response = await fetch(`${panel}/api/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, ...(totpCode ? { totpCode } : {}) }),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401 && data?.message === 'totp_required') return null;
  if (!response.ok || typeof data?.accessToken !== 'string') {
    throw new Error(`Вход не выполнен (${response.status}): ${JSON.stringify(data)}`);
  }
  return data.accessToken;
}

async function main() {
  const username = await ask('Логин администратора панели: ');
  const password = await askHidden('Пароль: ');
  let token = await login(username, password);
  if (!token) {
    token = await login(username, password, await ask('Код двухфакторной аутентификации: '));
  }
  if (!token) throw new Error('Не удалось войти');

  const expiresAt = expires ? new Date(`${expires}T23:59:59.000Z`).toISOString() : undefined;
  const created = [];
  for (let i = 0; i < count; i++) {
    const code = makeCode();
    const body = {
      code,
      isActive: true,
      availability: 'ALL',
      rewardType: type,
      reward: value,
      maxActivations: 1,
      ...(expiresAt ? { expiresAt } : {}),
    };
    const response = await fetch(`${panel}/api/admin/promocodes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      console.error(`Остановлено на коде ${i + 1}: ${response.status} ${await response.text()}`);
      break;
    }
    created.push(code);
    if (created.length % 25 === 0) console.log(`Создано ${created.length}…`);
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  writeFileSync(out, created.length ? `${created.join('\n')}\n` : '');
  console.log(`Создано ${created.length} из ${count}. Файл: ${out}`);
  console.log('Проверьте один код в кабинете и загрузите файл в админке игры.');
  if (created.length !== count) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
