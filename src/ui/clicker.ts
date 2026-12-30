import './clicker.css';
import type { Bootstrap, EventResponse } from '../adapter/types.ts';
import { logo } from './logo.ts';
import { points } from './strings.ts';

export function mountClicker(body: HTMLElement, data: Bootstrap, tap: () => Promise<EventResponse>, error: (e: unknown) => void) {
  const { goal, points: amount } = data.content.tapper;
  const card = document.createElement('section');
  card.className = 'card clicker';
  card.innerHTML = `<div class="row"><h2>Сфера d3mvpn</h2><b class="reward">+${points(amount)}</b></div>
    <button class="sphere" aria-label="Нажать на сферу">${logo}</button>
    <div class="row"><span></span><b></b></div><progress max="${goal}" aria-label="Прогресс до цели"></progress>`;
  body.append(card);
  const sphere = card.querySelector('button')!;
  function update() {
    const { count, doneDate } = data.state.tapper;
    const done = doneDate === data.config.today;
    const total = count === goal && !done ? 0 : count;
    sphere.disabled = done || !data.config.campaignActive;
    card.querySelector('span')!.textContent = done ? 'Баллы начислены' : 'Нажимай на сферу';
    card.querySelector('.row:last-of-type b')!.textContent = `${total} / ${goal}`;
    card.querySelector('progress')!.value = total;
  }
  update();
  let last = -Infinity;
  sphere.onclick = async () => {
    if (performance.now() - last < 60) return;
    last = performance.now();
    try {
      const { result } = await tap();
      update();
      const float = document.createElement('strong');
      float.textContent = result.tapperDone ? `+${points(result.pointsGained)}` : '+1';
      float.style.left = `${35+Math.random()*30}%`;
      sphere.append(float);
      setTimeout(() => float.remove(), 600);
    } catch (e) { error(e); }
  };
}
