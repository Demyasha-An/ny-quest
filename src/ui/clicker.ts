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
  card.innerHTML = `<div class="row"><h2>Волшебный шар</h2><b class="reward">+${days(reward)}${test ? ' · тест' : ''}</b></div>
    <button class="sphere" aria-label="Нажать на ёлочный шар"><i class="string" aria-hidden="true"></i>${logo}</button>
    <div class="row"><span></span><b></b></div><progress max="${goal}" aria-label="Прогресс до цели"></progress>
    <p class="note"></p>
    <p class="streak"><b></b><span></span></p>`;
  body.append(card);
  const sphere = card.querySelector('button')!;
  const note = card.querySelector('.note')!;
  const series = card.querySelector('.streak')!;
  function update() {
    const { count, doneDate } = data.state.tapper;
    const done = doneDate === data.config.today;
    const total = count === goal && !done ? 0 : count;
    sphere.disabled = done || !data.config.campaignActive;
    card.querySelector('.row:last-of-type span')!.textContent = done ? 'Готово' : 'Нажимай на шар';
    card.querySelector('.row:last-of-type b')!.textContent = `${total} / ${goal}`;
    card.querySelector('progress')!.value = total;
    note.textContent = !data.config.campaignActive ? 'Нажатия сейчас недоступны.'
      : test ? 'Тренировка: дни не начисляются, прогресс в турнир не переносится.'
      : done ? 'Цель на сегодня выполнена. Статус награды — в профиле.'
      : `Заполни шкалу до ${goal} — +${days(reward)} к подписке раз в сутки.`;
    const now = streak(data.state, data.config.today);
    series.classList.toggle('on', now.boost > 0);
    series.querySelector('b')!.textContent = now.days ? `Серия ${days(now.days)}${now.boost ? ` · +${now.boost}%` : ''}` : 'Серия прервана';
    series.querySelector('span')!.textContent = `${now.boost === 20 ? 'Каждый 5-й тап считается за два.'
      : now.boost === 10 ? 'Каждый 10-й тап считается за два.'
      : 'Со 2-го дня +10%, с 3-го +20%.'} Пропуск сбросит серию, не прогресс.`;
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
