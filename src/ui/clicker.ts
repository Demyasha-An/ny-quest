import './clicker.css';
import type { Bootstrap, EventResponse } from '../adapter/types.ts';
import { logo } from './logo.ts';
import { isTest, streak } from './rewards.ts';
import { days, scores } from './strings.ts';

export function mountClicker(body: HTMLElement, data: Bootstrap, tap: () => Promise<EventResponse>, error: (e: unknown) => void) {
  const { goal, days: reward } = data.content.tapper;
  const test = isTest(data);
  const card = document.createElement('section');
  card.className = 'card clicker';
  card.innerHTML = `<div class="row"><h2>Волшебный шар</h2><b class="reward">${test ? 'Тренировка' : `+${days(reward)}`}</b></div>
    <button class="sphere" aria-label="Нажать на ёлочный шар"><i class="string" aria-hidden="true"></i>${logo}</button>
    <div class="row count"><span></span><b></b></div><progress max="${goal}" aria-label="Прогресс до цели"></progress>
    <p class="note"></p>
    <div class="streak"><b class="streak-title"></b>
      <ol class="streak-line" aria-label="Ускорение по дням">
        <li><i></i>День 1<em>Старт</em></li><li><i></i>День 2<em>+10%</em></li><li><i></i>День 3+<em>+20%</em></li>
      </ol><p class="streak-note"></p></div>`;
  body.append(card);
  const sphere = card.querySelector('button')!;
  const note = card.querySelector('.note')!;
  const series = card.querySelector<HTMLElement>('.streak')!;
  const line = card.querySelector<HTMLElement>('.streak-line')!;
  function update() {
    const { count, doneDate } = data.state.tapper;
    const done = doneDate === data.config.today;
    const total = count === goal && !done ? 0 : count;
    sphere.disabled = done || !data.config.campaignActive;
    card.querySelector('.count span')!.textContent = done ? 'Готово' : 'Нажимай на шар';
    card.querySelector('.count b')!.textContent = `${total} / ${goal}`;
    card.querySelector('progress')!.value = total;
    note.textContent = !data.config.campaignActive ? 'Нажатия сейчас недоступны.'
      : test ? 'Тренировка: дни не начисляются, прогресс в турнир не переносится.'
      : done ? 'Цель на сегодня выполнена. Статус награды — в профиле.'
      : `Заполни шкалу до ${goal} — +${days(reward)} к подписке раз в сутки.`;
    const now = streak(data.state, data.config.today);
    const reached = Math.min(now.days, 3);
    line.style.setProperty('--fill', String(reached > 1 ? (reached - 1) / 2 : 0));
    series.querySelector('.streak-title')!.textContent = now.days ? `Серия: ${days(now.days)}` : 'Серия прервана';
    line.querySelectorAll('li').forEach((point, index) => {
      point.classList.toggle('on', index < reached);
      point.classList.toggle('now', now.counted && index === reached - 1);
    });
    series.querySelector('.streak-note')!.textContent = now.boost
      ? `Каждое ${now.boost === 20 ? '5-е' : '10-е'} нажатие считается за два.`
      : 'Пропуск сбросит серию, но не прогресс.';
  }
  update();
  let last = -Infinity;
  sphere.onclick = async () => {
    if (performance.now() - last < 60) return;
    last = performance.now();
    try {
      const { result, state } = await tap();
      update();
      const speed = streak(state, data.config.today).boost;
      const doubled = speed && state.tapper.todayTaps % (100 / speed) === 0;
      const float = document.createElement('strong');
      // В тестовом режиме дни не начисляются, поэтому показываем только шаг прогресса.
      float.textContent = result.ratingGained > 0 ? `+${scores(result.ratingGained)}`
        : result.tapperDone && !test ? `+${days(result.daysGained)}` : doubled ? '+2' : '+1';
      float.style.left = `${35+Math.random()*30}%`;
      sphere.append(float);
      setTimeout(() => float.remove(), 600);
    } catch (e) { error(e); }
  };
}
