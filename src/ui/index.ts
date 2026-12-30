import type { Bootstrap, GameAdapter } from '../adapter/types.ts';
import type { GameEvent } from '../core/types.ts';
import { glyph, winter } from './center-art.ts';
import { mountClicker } from './clicker.ts';
import { demoRating, trainingRating } from './demo-rating.ts';
import { giftBox } from './gift-box.ts';
import { parcel, play } from './gift-game.ts';
import { logo } from './logo.ts';
import { dayBonus, isTest, ratingPoints, streak } from './rewards.ts';
import { beforeStart, mskDate } from './refresh.ts';
import { days, scores, t } from './strings.ts';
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

  function displayScore(value: number) {
    for (const counter of root.querySelectorAll('.balance b, [data-rating]')) counter.textContent = String(value);
  }

  // Ответы на быстрые нажатия не должны перезаписывать более новое состояние.
  function send(event: GameEvent) {
    const pending = queue.then(async () => {
      const response = await adapter.send(event);
      data.state = response.state;
      displayScore(ratingPoints(data.state));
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
      <button class="balance" aria-label="Очки рейтинга, открыть рейтинг">${glyph('rating')}<b>${ratingPoints(data.state)}</b></button>
      </header><main></main><nav aria-label="Разделы"></nav></div>`;
    root.querySelector<HTMLElement>('.balance')!.onclick = () => show('rating');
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
    const today = data.config.today;
    const bonus = dayBonus(data.state, today);
    game.innerHTML = `<div class="panorama">${winter()}<div>${parcel}</div></div>
      <h2>${t.game}</h2><p>${t.hint}</p>
      <div class="stats"><div>Попыток сегодня<b>${remaining()} из ${data.content.game.attemptsPerDay}</b></div>
      <div>Очки рейтинга<b data-rating>${ratingPoints(data.state)}</b></div></div>
      <p class="bonus">${bonus ? `Бонус дня: +${bonus} за первую завершённую попытку с попаданием`
        : data.state.game.bonusDate === today ? 'Бонус дня получен' : 'Бонус дня: со 2-го дня серии'}</p>`;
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
      play(root.querySelector('main')!, data, send, game => {
        busy = false;
        const body = shell('hub');
        body.innerHTML = `<section class="card result">${parcel}
          <h1>Попытка завершена</h1>
          <h2>Попаданий: ${game.catches}</h2>${game.bonus ? `<p>Бонус за серию: +${game.bonus}</p>` : ''}
          <p>Очки рейтинга: ${ratingPoints(data.state)}</p>
          <p>Осталось попыток: ${remaining()}</p></section>`;
        const panel = body.querySelector('section')!;
        playAction(panel, t.replay);
        panel.append(button('Посмотреть рейтинг', () => show('rating'), 'secondary'));
      }, failure);
    } catch (e) { busy = false; failure(e, load); }
  }

  async function rating(body: HTMLElement, showDemo = true) {
    await queue;
    const canPreview = (__DEV__ && adapter.kind === 'dev') || trainingRating(data.config);
    const preview = canPreview && showDemo;
    const { top, me } = preview ? demoRating() : await adapter.leaderboard();
    if (!body.isConnected) return;
    if (!preview) displayScore(me?.catches ?? ratingPoints(data.state));
    body.innerHTML = `<h1>Рейтинг</h1><section class="card">
      <div class="row"><h2>${preview ? 'Место в демо' : 'Моё место'}</h2><b>${me ? `№ ${me.place}` : '—'}</b></div>
      <p>${me ? `Очков: ${me.catches}` : data.player.superuser || data.player.id.startsWith('dev:')
        ? 'Тестовый аккаунт не участвует в рейтинге.' : 'Заверши попытку, чтобы попасть в рейтинг.'}</p>
      <p class="rule">Складываем очки всех завершённых попыток, бонусы серии и очки за друзей. При равенстве выше тот, кто набрал сумму раньше.</p></section>
      <section class="card"><h2>${preview ? 'Топ-20 · Демо' : 'Топ-20'}</h2>${top.length ? `<table><thead><tr><th>Место</th><th>Игрок</th><th>Очки</th></tr></thead>
      <tbody>${top.slice(0,20).map(p => `<tr class="${me?.place === p.place ? 'mine' : ''}"><td>${p.place}</td>
      <td>${escape(p.name)}</td><td>${p.catches}</td></tr>`).join('')}</tbody></table>` : '<p>Здесь появятся первые результаты.</p>'}</section>`;
    const panel = body.querySelector('section')!;
    if (canPreview) {
      if (preview) panel.insertAdjacentHTML('beforeend', '<p class="rule">Пример с вымышленными игроками. Очки в шапке — твои настоящие.</p>');
      panel.append(button(preview ? 'Показать реальный рейтинг' : 'Посмотреть демо', () => {
        void rating(body, !preview).catch(error => failure(error, load));
      }, 'secondary'));
    }
    if (!preview) playAction(panel, remaining() === data.content.game.attemptsPerDay ? t.play : t.replay);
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
    const at = new Date(drawAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' });
    body.innerHTML = `<h1>Призы</h1><section class="card draw">
      <h2>${drawn ? 'Итоги розыгрыша' : 'Розыгрыш призов'}</h2>
      <p class="when"><time datetime="${escape(drawAt)}">${date(drawAt).replace(' г.', '')}</time><span>${at} МСК</span></p></section>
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
    displayScore(ratingPoints(data.state));
    const { player, config, state, codes, pendingPoints, earnedDays, pendingDays, content } = data;
    const { inviter, invited, minTaps, maxFriends } = content.referral;
    const series = streak(state, config.today);
    body.innerHTML = `<h1>Профиль</h1><section class="card"><h2>${escape(player.name)}</h2>
      <div class="row">Дней к подписке<b>${earnedDays ?? 0}</b></div>
      <div class="row">Ожидают переноса<b>${pendingDays ?? 0}</b></div>
      <p>${isTest(data) ? 'Тест: дни не начисляются.' : 'Дни переносит администратор.'}</p>
      <div class="row">Серия<b>${series.days ? `${days(series.days)}${series.boost ? ` · +${series.boost}%` : ''}` : 'прервана'}</b></div>
      <div class="row">Очки рейтинга<b>${ratingPoints(state)}</b></div></section>
      ${state.points > 0 || (pendingPoints ?? 0) > 0 ? `<section class="card"><h2>Архив начислений</h2>
      <p>Эти баллы d3mvpn не входят в рейтинг.</p>
      <div class="row">Всего<b>${state.points}</b></div>
      <div class="row">Ожидают переноса в кабинет<b>${pendingPoints ?? 0}</b></div></section>` : ''}`;
    mountSubscription(body, config.cabinetUrl, adapter);
    const friends = document.createElement('section');
    friends.className = 'card';
    friends.innerHTML = `<div class="row"><h2>Друзья</h2><b>${state.referrals} из ${maxFriends}</b></div>`;
    if (config.inviteUrl) {
      friends.insertAdjacentHTML('beforeend', `<p>В рейтинг: тебе +${scores(inviter)}, другу +${scores(invited)}. Вы оба должны участвовать, а друг — нажать на шар ${minTaps} раз. Бонусные нажатия не считаются.</p>`);
      friends.append(button('Пригласить друга', () => adapter.share(`${t.share} Нажми на шар ${minTaps} раз и получи +${scores(invited)} в рейтинг.`, config.inviteUrl)), copyField(config.inviteUrl, 'Скопировать ссылку'));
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
