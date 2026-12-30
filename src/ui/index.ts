import type { Bootstrap, GameAdapter } from '../adapter/types.ts';
import type { GameEvent } from '../core/types.ts';
import { glyph, winter } from './center-art.ts';
import { mountClicker } from './clicker.ts';
import { giftBox } from './gift-box.ts';
import { parcel, play } from './gift-game.ts';
import { logo } from './logo.ts';
import { beforeStart, mskDate } from './refresh.ts';
import { points, t } from './strings.ts';
import { mountSubscription } from './subscription.ts';

type Tab = keyof typeof t.tabs;
type Failure = { code?: string; reason?: keyof typeof t.gate; channelUrl?: string; cabinetUrl?: string };
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const date = (value: string) => new Date(value).toLocaleDateString('ru-RU', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow',
});

function button(text: string, handler: () => void, style = 'primary') {
  const btn = document.createElement('button');
  btn.className = style;
  btn.textContent = text;
  btn.onclick = handler;
  return btn;
}

function copyField(value: string, label: string) {
  const row = document.createElement('div');
  row.className = 'copy';
  const field = document.createElement('input');
  field.readOnly = true;
  field.value = value;
  field.setAttribute('aria-label', label);
  field.onclick = () => field.select();
  const copy = button(label, async () => {
    try {
      await navigator.clipboard.writeText(value);
      copy.textContent = 'Скопировано';
    } catch {
      field.select();
      copy.textContent = document.execCommand('copy') ? 'Скопировано' : 'Выделено';
    }
    setTimeout(() => copy.textContent = label, 1800);
  }, 'secondary');
  row.append(field, copy);
  return row;
}

export async function mount(root: HTMLElement, adapter: GameAdapter) {
  let data: Bootstrap;
  let current: Tab = 'hub';
  let day = mskDate();
  let busy = false;
  let queue = Promise.resolve();
  let clock: number | undefined;

  /** Сколько осталось до розыгрыша: дни и часы по московскому времени сервера. */
  function untilDraw() {
    const left = Date.parse(data.config.drawAt) - Date.now();
    if (!(left > 0)) return 'завершён';
    const seconds = Math.floor(left / 1000);
    const days = Math.floor(seconds / 86400);
    const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
      .map(n => String(n).padStart(2, '0')).join(':');
    return days ? `${days} дн. ${time}` : time;
  }

  function failure(error: unknown, retry: () => void) {
    const e = error as Failure;
    const gate = e.code === 'not_eligible';
    const reason = e.reason === 'channel' || e.reason === 'subscription' ? e.reason : 'unavailable';
    const channel = e.channelUrl || data?.config.channelUrl;
    const cabinet = e.cabinetUrl || data?.config.cabinetUrl;
    root.innerHTML = `<div class="ny-gate"><section class="card gate">
      ${logo}<h1>${gate ? 'Участие' : t.error}</h1>${gate ? `<p>${t.gate[reason]}</p>` : ''}</section></div>`;
    const panel = root.querySelector('section')!;
    if (gate && channel) panel.append(button('Подписаться на канал', () => adapter.openUrl(channel), reason === 'channel' ? 'primary' : 'secondary'));
    if (gate && cabinet) panel.append(button('Открыть кабинет', () => adapter.openUrl(cabinet), reason === 'subscription' ? 'primary' : 'secondary'));
    panel.append(button(gate ? 'Проверить ещё раз' : t.retry, gate ? load : retry, gate ? 'plain' : 'primary'));
    if (!gate && data) panel.append(button('На главную', load, 'plain'));
  }

  async function load() {
    root.innerHTML = '<div class="ny-gate" role="status">Загрузка…</div>';
    busy = true;
    try {
      await queue;
      data = await adapter.bootstrap();
      day = mskDate();
      show(current);
    } catch (e) { failure(e, load); }
    finally { busy = false; }
  }

  // Ответы на быстрые нажатия не должны перезаписывать более новое состояние.
  function send(event: GameEvent) {
    const pending = queue.then(async () => {
      const response = await adapter.send(event);
      data.state = response.state;
      const counter = root.querySelector('.balance b');
      if (counter) counter.textContent = points(data.state.points);
      return response;
    });
    queue = pending.then(() => {}, () => {});
    return pending;
  }

  function shell(tab: Tab) {
    current = tab;
    window.clearInterval(clock);
    root.innerHTML = `<div class="layout"><header><div class="brand">${logo}d3mvpn</div>
      <div class="countdown" role="timer" aria-live="off" aria-label="Время до розыгрыша призов"><span>До розыгрыша</span><b></b></div>
      <button class="balance" aria-label="Баллы d3mvpn, открыть профиль">${glyph('points')}<b>${points(data.state.points)}</b></button>
      </header><main></main><nav aria-label="Разделы"></nav></div>`;
    root.querySelector('button')!.onclick = () => show('profile');
    const left = root.querySelector<HTMLElement>('.countdown b')!;
    const tick = () => { left.textContent = untilDraw(); };
    tick();
    clock = window.setInterval(() => {
      if (!left.isConnected) return window.clearInterval(clock);
      tick();
    }, 1000);
    const nav = root.querySelector('nav')!;
    for (const key of Object.keys(t.tabs) as Tab[]) {
      const item = button(t.tabs[key], () => show(key), 'tab');
      item.insertAdjacentHTML('afterbegin', glyph(key));
      if (key === tab) item.setAttribute('aria-current', 'page');
      nav.append(item);
    }
    window.scrollTo(0, 0);
    return root.querySelector('main')!;
  }

  function remaining() {
    const game = data.state.game;
    return data.content.game.attemptsPerDay - (game.date === data.config.today ? game.attempts : 0);
  }
  function playAction(panel: HTMLElement, label: string) {
    if (remaining() > 0 && data.config.campaignActive) {
      panel.append(button(label, start));
    } else {
      const msg = document.createElement('p');
      msg.textContent = data.config.campaignActive ? t.limit : beforeStart(data.config)
        ? `Начало — ${date(data.config.startDate)}` : 'Игра завершена';
      panel.append(msg);
    }
  }
  function home(body: HTMLElement) {
    body.className = 'home';
    mountClicker(body, data, () => send({type: 'tap', now: Date.now(), date: data.config.today}), e => {
      if ((e as Failure).code !== 'rate_limited' && body.isConnected) failure(e, load);
    });
    const game = document.createElement('section');
    game.className = 'card preview';
    game.innerHTML = `<div class="panorama">${winter()}<div>${parcel}</div></div>
      <h2>${t.game}</h2><p>${t.hint}</p>
      <div class="stats"><div>Попыток сегодня<b>${remaining()} из ${data.content.game.attemptsPerDay}</b></div>
      <div>Лучший результат<b>${data.state.game.best?.catches ?? '—'}</b></div></div>`;
    playAction(game, t.play);
    body.append(game);
  }

  async function start() {
    if (busy) return;
    if (day !== mskDate()) return load();
    busy = true;
    window.clearInterval(clock);
    root.innerHTML = '<div class="ny-gate">Готовим подарки…</div>';
    try {
      await send({type:'roundStart', now: Date.now(), date: data.config.today, seed: 1});
      root.innerHTML = '<main class="arena"></main>';
      window.scrollTo(0, 0);
      play(root.querySelector('main')!, data, send, (best, catches) => {
        busy = false;
        const body = shell('hub');
        body.innerHTML = `<section class="card result">${parcel}
          <h1>${best ? 'Новый рекорд!' : 'Игра окончена'}</h1>
          <h2>Попаданий: ${catches}</h2><p>Лучший результат: ${data.state.game.best?.catches ?? catches}</p>
          <p>Осталось попыток: ${remaining()}</p></section>`;
        const panel = body.querySelector('section')!;
        playAction(panel, t.replay);
        panel.append(button('Посмотреть рейтинг', () => show('rating'), 'secondary'));
      }, failure);
    } catch (e) { busy = false; failure(e, load); }
  }

  async function rating(body: HTMLElement) {
    const { top, me } = await adapter.leaderboard();
    body.innerHTML = `<h1>Рейтинг</h1><section class="card">
      <div class="row"><h2>Моё место</h2><b>${me ? `№ ${me.place}` : '—'}</b></div>
      <p>${me ? `Попаданий: ${me.catches}` : data.player.superuser || data.player.id.startsWith('dev:')
        ? 'Тестовый аккаунт не участвует в рейтинге.' : 'Заверши попытку, чтобы попасть в рейтинг.'}</p></section>
      <section class="card"><h2>Топ-20</h2>${top.length ? `<table><thead><tr><th>Место</th><th>Игрок</th><th>Очки</th></tr></thead>
      <tbody>${top.slice(0,20).map(p => `<tr class="${me?.place === p.place ? 'mine' : ''}"><td>${p.place}</td>
      <td>${escape(p.name)}</td><td>${p.catches}</td></tr>`).join('')}</tbody></table>` : '<p>Здесь появятся первые результаты.</p>'}</section>`;
    playAction(body.querySelector('section')!, t.replay);
  }

  async function prizes(body: HTMLElement) {
    const { drawn, mine, drawAt } = await adapter.prizes();
    const list = data.content.prizes;
    // Первые три места — на пьедестале из подарочных коробок, остальные — таблицей.
    const podium = [2, 1, 3].map(place => list.find(p => p.places[0] === place && p.places[1] === place))
      .filter(p => p !== undefined)
      .map(p => `<div class="step place-${p.places[0]}${mine?.place === p.places[0] ? ' mine' : ''}">
        <div class="prize"><b>${p.places[0]} место</b><p>${escape(p.title)}</p></div>
        <div class="gift" aria-hidden="true">${giftBox(p.places[0])}</div></div>`).join('');
    const rest = list.filter(p => p.places[0] > 3 || p.places[1] !== p.places[0]);
    body.innerHTML = `<h1>Призы</h1><section class="card">
      <h2>${drawn ? 'Итоги розыгрыша' : 'Розыгрыш призов'}</h2><p>${date(drawAt)}</p></section>
      ${podium ? `<section class="card podium-card"><h2>Главные призы</h2><div class="podium">${podium}</div></section>` : ''}
      <section class="card"><h2>Остальные места</h2><table><thead><tr><th>Место</th><th>Приз</th></tr></thead>
      <tbody>${rest.map(({ places: [a,b], title }) => `<tr class="${mine && mine.place >= a && mine.place <= b ? 'mine' : ''}">
        <td>${a === b ? a : `${a}–${b}`}</td><td>${escape(title)}</td></tr>`).join('')}</tbody></table></section>`;
    if (!drawn) return;
    const panel = body.querySelector('section')!;
    const place = mine?.place ?? (await adapter.leaderboard()).me?.place;
    panel.insertAdjacentHTML('beforeend', `<b>Моё место: ${place ?? '—'}</b>`);
    if (mine) panel.append(copyField(mine.code, 'Скопировать код'));
    else panel.insertAdjacentHTML('beforeend', '<p>В этот раз без приза.</p>');
  }

  async function profile(body: HTMLElement) {
    await queue;
    const fresh = await adapter.bootstrap();
    if (!body.isConnected) return;
    data = fresh;
    const { player, config, state, codes, pendingPoints, content } = data;
    const { inviter, invited, minTaps, maxFriends } = content.referral;
    body.innerHTML = `<h1>Профиль</h1><section class="card"><h2>${escape(player.name)}</h2>
      <div class="row">Всего баллов d3mvpn<b>${state.points}</b></div>
      <div class="row">Ожидают переноса в кабинет<b>${pendingPoints ?? 0}</b></div></section>`;
    mountSubscription(body, config.cabinetUrl, adapter);
    const friends = document.createElement('section');
    friends.className = 'card';
    friends.innerHTML = `<div class="row"><h2>Друзья</h2><b>${state.referrals} из ${maxFriends}</b></div>`;
    if (config.inviteUrl) {
      friends.insertAdjacentHTML('beforeend', `<p>Когда друг нажмёт на сферу ${minTaps} раз, ты получишь ${points(inviter)}, а друг — ${points(invited)}.</p>`);
      friends.append(button('Пригласить друга', () => adapter.share(t.share, config.inviteUrl)), copyField(config.inviteUrl, 'Скопировать ссылку'));
    } else friends.insertAdjacentHTML('beforeend','<p>Приглашения пока недоступны.</p>');
    body.append(friends);
    const history = document.createElement('section');
    history.className = 'card';
    history.innerHTML = '<h2>Полученные коды</h2>';
    for (const value of Object.values(codes ?? {})) history.append(copyField(value, 'Скопировать код'));
    if (!history.querySelector('input')) history.insertAdjacentHTML('beforeend', '<p>Кодов пока нет.</p>');
    body.append(history);
    if (player.superuser && adapter.reset) body.append(button('Сбросить прогресс', async () => {
      if (!confirm('Сбросить весь прогресс?')) return;
      try { data = await adapter.reset!(); show('hub'); }
      catch (e) { failure(e, load); }
    }, 'secondary'));
  }

  function show(tab: Tab) {
    const body = shell(tab);
    if (tab === 'hub') return home(body);
    body.innerHTML = '<p role="status">Загрузка…</p>';
    void ({ rating, gift: prizes, profile })[tab](body).catch(e => {
      if (body.isConnected) failure(e, () => show(tab));
    });
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !busy && data && day !== mskDate()) void load();
  });
  await load();
}
