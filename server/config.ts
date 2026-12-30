import { randomBytes } from 'node:crypto';

export function config(env: NodeJS.ProcessEnv = process.env) {
  const dev = env.DEV_MODE === '1';
  function required(key: string, fallback = '') {
    const value = env[key]?.trim();
    if (!dev && !value) throw new Error(`Missing ${key}`);
    return value || fallback;
  }
  function integer(key: string, fallback: number, min: number, max: number) {
    const n = Number(env[key] || fallback);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Invalid ${key}`);
    return n;
  }
  const start = env.CAMPAIGN_START || '2027-01-02';
  if (!/^\d{4}-\d\d-\d\d$/.test(start) || new Date(start).toISOString().slice(0, 10) !== start)
    throw new Error('Invalid CAMPAIGN_START');
  const port = integer('PORT', 8080, 0, 65535);
  const trainingOnly = env.TRAINING_ONLY === '1';
  const origin = trainingOnly ? '' : env.REZEIS_ORIGIN?.trim() || '';
  if (origin) {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || ![url.origin, `${url.origin}/`].includes(origin))
      throw new Error('Invalid REZEIS_ORIGIN');
  }
  const drawAt = env.DRAW_AT || '2027-01-12T20:00:00+03:00';
  // Нечитаемое время розыгрыша остановило бы запуск: игра после него запрещена.
  if (!Number.isFinite(Date.parse(drawAt))) throw new Error('Invalid DRAW_AT');
  const channel = env.CHANNEL_ID?.trim().replace(/^@/, '') || '';
  const username = channel && !/^-?\d+$/.test(channel) ? channel : '';
  return {
    channelId: username ? `@${username}` : channel,
    channelUrl: env.CHANNEL_URL?.trim() || (username ? `https://t.me/${username}` : ''),
    dev, port, start,
    /** Временный доступ к игре без проверки участия; на розыгрыш не распространяется. */
    trainingOnly,
    openAccess: trainingOnly || env.OPEN_ACCESS === '1',
    rezeis: {
      origin: origin.replace(/\/$/, ''),
      key: trainingOnly ? '' : env.REZEIS_API_KEY?.trim() || '',
      previewId: dev ? env.REZEIS_DEV_TELEGRAM_ID?.trim() || '' : '',
    },
    publicUrl: required('PUBLIC_URL', `http://localhost:${port}`),
    cabinetUrl: trainingOnly ? '' : required('CABINET_URL'),
    botToken: required('BOT_TOKEN'),
    botUsername: env.BOT_USERNAME?.replace(/^@/, '') || '',
    secret: required('SESSION_SECRET', randomBytes(32).toString('hex')),
    adminToken: required('ADMIN_TOKEN'),
    dbPath: env.DB_PATH || './data/ny-quest.db',
    contentDir: env.CONTENT_DIR || './content',
    days: integer('CAMPAIGN_DAYS', 11, 1, 366),
    drawAt,
    reminderHour: integer('REMINDER_HOUR_MSK', 12, 0, 23),
    /** Telegram ID тестовых аккаунтов через запятую. */
    superusers: (env.SUPERUSER_IDS || '').split(',').map(s => s.trim()).filter(Boolean),
  };
}
export type Config = ReturnType<typeof config>;

export function campaign(cfg: Config, now = Date.now()) {
  const local = new Date(now + 3 * 3600000);
  const today = local.toISOString().slice(0, 10);
  const n = 1 + (Date.parse(today) - Date.parse(cfg.start)) / 86400000;
  const day = !cfg.trainingOnly && n >= 1 && n <= cfg.days ? n : 0;
  return { today, day, campaignActive: day !== 0, hour: local.getUTCHours() };
}
