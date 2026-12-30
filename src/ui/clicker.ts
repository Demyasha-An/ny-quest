import './clicker.css';

const goal = 1000;
const step = 100;

interface ClickerOptions {
  count: number;
  claimed: boolean;
  unlocked: boolean;
  stock: { left: number; limit: number; test: boolean };
  tap: () => Promise<{ count: number; unlocked: boolean; stock?: ClickerOptions['stock'] }>;
  shop: () => void;
}

export function mountClicker(body: HTMLElement, options: ClickerOptions): () => void {
  const card = document.createElement('section');
  card.className = 'ny-charge';
  card.innerHTML = `
    <header>
      <h2>Заряд сферы</h2>
      <strong>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          <path d="M10 2Q11 12 20 13Q11 14 10 24Q9 14 0 13Q9 12 10 2M19 0Q20 5 24 5Q20 6 19 10Q18 6 14 5Q18 5 19 0"/>
        </svg>+3 искры за 100
      </strong>
    </header>
    <button type="button" class="ny-orb" aria-label="Зарядить сферу">
      <svg aria-hidden="true" viewBox="0 0 220 220" fill="none" stroke="#dac2ff33">
        <circle cx="110" cy="110" r="107" pathLength="30" stroke-dasharray=".045 .955" stroke-width="4"/>
        <circle cx="110" cy="110" r="98" stroke-width="5"/>
        <circle class="ny-charge-ring" cx="110" cy="110" r="98" pathLength="100"
          transform="rotate(-90 110 110)" stroke-width="5" stroke-linecap="round" stroke-dasharray="100"/>
      </svg>
      <span class="ny-orb-core" aria-hidden="true">
        <svg viewBox="0 0 100 120">
          <path fill="#fff" d="M67 4Q71 1 70 7L58 46L88 43Q94 43 90 49L33 116Q28 121 30 113L42 73L12 76Q6 76 10 70Z"/>
          <path fill="#ddc3ff" d="M10 73L49 62L30 114L42 73L12 76Q8 76 10 73"/>
          <path fill="#fff" d="M15 20Q16 30 25 31Q16 32 15 42Q14 32 5 31Q14 30 15 20M84 78Q85 91 96 92Q85 93 84 106Q83 93 72 92Q83 91 84 78"/>
        </svg>
      </span>
      <span class="ny-orb-burst" aria-hidden="true"></span>
    </button>
    <div role="status" aria-atomic="true">
      <div class="ny-charge-count"><b></b> / 1 000</div>
      <progress max="1000" aria-label="Нажатия за цикл"></progress>
      <p></p>
    </div>
    <p class="ny-charge-limit">До 30 искр в сутки · Прогресс сохраняется</p>
    <footer>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round">
        <rect x="2" y="8" width="20" height="4" rx="1"/>
        <path d="M4 12V21H20V12M12 21V8C10-2 0 5 7 8M12 8C14-2 24 5 17 8"/>
      </svg>
      <div><b>+3 дня VPN</b><p class="ny-stock"></p></div>
      <button type="button" class="primary" hidden>В магазин</button>
    </footer>
    <p class="ny-prize-info"></p>`;

  const orb = card.querySelector<HTMLButtonElement>('.ny-orb')!;
  const ring = card.querySelector<SVGCircleElement>('.ny-charge-ring')!;
  const burst = card.querySelector<HTMLElement>('.ny-orb-burst')!;
  const counter = card.querySelector('b')!;
  const progress = card.querySelector('progress')!;
  const hint = card.querySelector('p')!;
  const prize = card.querySelector('.ny-prize-info')!;
  let stock = options.stock;
  const shop = card.querySelector('footer button') as HTMLButtonElement;
  let { count, unlocked } = options;
  let disposed = false;
  let pending = false;
  let lastRequest = -Infinity;

  function paint() {
    const { left, limit, test } = stock;
    card.querySelector('.ny-stock')!.textContent = `${test ? 'Тест · ' : ''}Осталось ${left} из ${limit}`;
    const done = count >= goal;
    orb.disabled = done;
    const remaining = step - count % step;
    ring.style.strokeDashoffset = String(done ? 0 : remaining);
    counter.textContent = String(count);
    progress.value = count;
    hint.textContent = done ? 'Сфера заряжена! Новый цикл завтра'
      : `Нажимай на сферу · До +3 искр: ${remaining}`;
    shop.hidden = !unlocked || options.claimed || left <= 0;
    prize.textContent = options.claimed ? 'Приз получен. Дальше — только искры.'
      : left <= 0 ? 'Сейчас призов нет. Искры можно зарабатывать и дальше.'
      : unlocked ? 'Приз доступен в магазине, пока есть в наличии. Брони нет.'
      : 'После первых 1 000 нажатий забери приз в магазине. Нажатия не бронируют приз.';
  }

  function flash() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const start = Math.random() * 60;
    for (let i = 0; i < 6; i++) {
      const spark = document.createElement('i');
      spark.style.setProperty('--angle', `${start + i * 60}deg`);
      spark.onanimationend = () => spark.remove();
      burst.append(spark);
    }
  }

  async function press() {
    if (disposed || pending || count >= goal) return;
    const now = performance.now();
    // At 60 ms between requests we stay below 1,100 per minute.
    if (now - lastRequest < 60) return;
    lastRequest = now;
    pending = true;
    orb.setAttribute('aria-busy', 'true');
    try {
      const result = await options.tap();
      if (disposed) return;
      const advanced = result.count > count;
      count = result.count;
      stock = result.stock ?? stock;
      unlocked = result.unlocked;
      paint();
      if (advanced) flash();
    } catch {
      if (!disposed) hint.textContent = 'Нет подтверждения. Нажми ещё раз';
    } finally {
      pending = false;
      orb.removeAttribute('aria-busy');
    }
  }

  paint();
  orb.addEventListener('click', press);
  shop.addEventListener('click', options.shop);
  body.append(card);
  return () => {
    disposed = true;
    orb.removeEventListener('click', press);
    shop.removeEventListener('click', options.shop);
    card.remove();
  };
}
