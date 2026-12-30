import type { Content } from './types.ts';

const ID = /^[a-z][a-z0-9-]{1,39}$/;

function whole(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function text(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function fraction(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

/** Возвращает список проблем; пустой массив — контент валиден. */
export function validateContent(content: Content): string[] {
  const problems: string[] = [];
  const fail = (path: string, message: string) => problems.push(`${path}: ${message}`);

  if (!whole(content?.version, 1, 1000)) fail('version', 'нужно целое число от 1');
  if (!text(content?.title, 64)) fail('title', 'нужен текст до 64 знаков');

  if (!whole(content?.tapper?.goal, 1, 100_000)) fail('tapper.goal', 'целое от 1 до 100000');
  if (!whole(content?.tapper?.points, 1, 1000)) fail('tapper.points', 'целое от 1 до 1000');

  if (!whole(content?.game?.attemptsPerDay, 1, 10)) fail('game.attemptsPerDay', 'целое от 1 до 10');
  if (!whole(content?.game?.duration, 10, 120)) fail('game.duration', 'целое от 10 до 120 секунд');
  if (!whole(content?.game?.gifts, 1, 100)) fail('game.gifts', 'целое от 1 до 100');
  if (!whole(content?.game?.cooldownMs, 100, 5000)) fail('game.cooldownMs', 'целое от 100 до 5000 мс');
  if (!whole(content?.game?.flightMs, 50, 1500)) fail('game.flightMs', 'целое от 50 до 1500 мс');
  if (!fraction(content?.game?.catchRadius?.x, 0.01, 0.5)) fail('game.catchRadius.x', 'от 0.01 до 0.5');
  if (!fraction(content?.game?.catchRadius?.y, 0.01, 0.5)) fail('game.catchRadius.y', 'от 0.01 до 0.5');

  if (!whole(content?.referral?.inviter, 1, 1000)) fail('referral.inviter', 'целое от 1 до 1000');
  if (!whole(content?.referral?.invited, 1, 1000)) fail('referral.invited', 'целое от 1 до 1000');
  if (!whole(content?.referral?.minTaps, 1, 100_000)) fail('referral.minTaps', 'целое от 1 до 100000');
  if (!whole(content?.referral?.maxFriends, 1, 1000)) fail('referral.maxFriends', 'целое от 1 до 1000');

  if (!Array.isArray(content?.prizes) || !content.prizes.length || content.prizes.length > 20) {
    fail('prizes', 'нужно от 1 до 20 призов');
    return problems;
  }
  const ids = new Set<string>();
  const taken = new Set<number>();
  content.prizes.forEach((prize, index) => {
    const at = `prizes[${index}](${prize?.id})`;
    if (!prize || typeof prize !== 'object') {
      fail(at, 'приз должен быть объектом');
      return;
    }
    if (!ID.test(prize.id)) fail(at, `id должен быть вида ${ID}`);
    if (ids.has(prize.id)) fail(at, 'повторный id приза');
    ids.add(prize.id);
    const [from, to] = Array.isArray(prize.places) ? prize.places : [];
    if (!whole(from, 1, 100) || !whole(to, from, 100)) {
      fail(at, 'places: диапазон мест от 1 до 100');
    } else {
      for (let place = from; place <= to; place++) {
        if (taken.has(place)) fail(at, `место ${place} уже занято другим призом`);
        taken.add(place);
      }
      if (prize.count !== to - from + 1) fail(at, 'count должен равняться числу мест');
    }
    if (!text(prize.title, 64)) fail(at, 'title: нужен текст до 64 знаков');
    if (!text(prize.description, 200)) fail(at, 'description: нужен текст до 200 знаков');
    if (!text(prize.icon, 8)) fail(at, 'icon: нужен символ до 8 знаков');
    const benefit = prize.benefit;
    if (!benefit || typeof benefit !== 'object') fail(at, 'benefit: нужен объект');
    else if (benefit.type === 'subscription') {
      if (!whole(benefit.months, 1, 24)) fail(at, 'benefit.months: целое от 1 до 24');
    } else if (benefit.type === 'days') {
      if (!whole(benefit.value, 1, 3650)) fail(at, 'benefit.value: целое от 1 до 3650');
    } else if (benefit.type === 'discount') {
      if (!whole(benefit.percent, 1, 100)) fail(at, 'benefit.percent: целое от 1 до 100');
    } else fail(at, 'benefit.type: subscription, days или discount');
  });

  return problems;
}
