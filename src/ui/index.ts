import type { Bootstrap, GameAdapter, RewardKind } from '../adapter/types.ts';
import type { EventResult, GameEvent, StatKey } from '../core/types.ts';
import { t } from './strings.ts';
import { beforeStart, needsRefresh } from './refresh.ts';
import './styles.css';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...children: (Node | string)[]) {
  const node = document.createElement(tag);
  node.className = cls;
  node.append(...children);
  return node;
}

function icon(text: string, cls = '') {
  const node = el('span', cls, text);
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function landscape() {
  const forest = el('div', 'forest');
  forest.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 7; i++) {
    const pine = el('i', 'pine', el('i'), el('i'), el('i'));
    if (i === 3) pine.append(icon('★', 'star'));
    forest.append(pine);
  }
  return forest;
}

function clock(at: string, label = t.draw, done = t.drawn) {
  const remaining = Math.ceil((Date.parse(at) - Date.now()) / 1000);
  if (!(remaining > 0)) return done;
  const time = [Math.floor(remaining / 3600) % 24, Math.floor(remaining / 60) % 60, remaining % 60];
  return `${label} · ${Math.floor(remaining / 86400)} ${t.days} ${time.map(n => String(n).padStart(2, '0')).join(':')}`;
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(date));
}

async function copy(value: string, parent: HTMLElement) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const input = el('textarea', 'clipboard');
    input.value = value;
    const previous = document.activeElement;
    parent.append(input);
    try {
      input.select();
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      input.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  }
}

type Screen = 'hub' | 'scene' | 'ending' | 'gallery';
const stats: [StatKey, string][] = [['warmth', '🔥'], ['time', '⏳'], ['wit', '💡']];

export function mount(container: HTMLElement, adapter: GameAdapter): () => void {
  const main = el('div', 'page');
  const live = el('div', 'notice');
  live.setAttribute('aria-live', 'polite');
  const root = el('div', 'ny-game', main, live);
  root.lang = 'ru';
  container.append(root);
  let data: Bootstrap;
  let ready = false;
  let busy = false;
  let disposed = false;
  let result: EventResult | undefined;
  let timer: number | undefined;
  let messageTimer: number | undefined;
  let screen: Screen = 'hub';
  let previousSparks = 0;

  function notify(message: string) {
    window.clearTimeout(messageTimer);
    live.textContent = message;
    messageTimer = window.setTimeout(() => { live.textContent = ''; }, 5000);
  }

  function button(label: string, action: () => void, cls = '', symbol = '') {
    const b = el('button', cls, el('span', '', label));
    b.type = 'button';
    if (symbol) b.append(icon(symbol));
    b.onclick = () => {
      if (busy || disposed) return;
      try { action(); } catch { notify(t.actionError); }
    };
    return b;
  }

  async function request(task: () => Promise<void>, initial = false) {
    if (busy || disposed) return;
    busy = true;
    live.textContent = '';
    root.setAttribute('aria-busy', 'true');
    const controls = root.querySelectorAll('button:enabled');
    controls.forEach(b => b.setAttribute('disabled', ''));
    try {
      await task();
    } catch (error) {
      if (disposed) return;
      const e = error as { code?: string; error?: string; message?: string } | null;
      const code = e?.code ?? e?.error ?? e?.message ?? String(error);
      if (initial) {
        main.replaceChildren(el('section', 'splash', icon('☃'), el('h1', '', t.error), button(t.retry, bootstrap, 'primary')));
      } else if (code === 'campaign_over') {
        data = { ...data, config: { ...data.config, campaignActive: false } };
        render('hub');
      }
      notify(t.errors.get(code) ?? t.network);
    } finally {
      busy = false;
      root.removeAttribute('aria-busy');
      controls.forEach(b => b.removeAttribute('disabled'));
    }
  }

  function bootstrap() {
    main.replaceChildren(el('section', 'splash', icon('❄'), el('h1', '', t.loading)));
    void request(async () => {
      data = await adapter.bootstrap();
      ready = true;
      if (!disposed) render('hub');
    }, true);
  }

  function modal(title: string, ...body: HTMLElement[]) {
    const dialog = el('dialog', 'card popup');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-label', title);
    const close = button(t.close, () => dialog.close(), 'secondary wide');
    dialog.append(icon('🎁', 'parcel'), el('h2', '', title), ...body, close, live);
    root.append(dialog);
    dialog.onclose = () => {
      root.append(live);
      dialog.remove();
      if (!disposed) main.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    };
    dialog.showModal();
  }

  function send(event: GameEvent) {
    void request(async () => {
      const response = await adapter.send(event);
      if (disposed) return;
      const { state, rewards } = response;
      data = { ...data, state, rewards };
      result = response.result;
      if (result.gift) {
        render('hub', true);
        const hint = result.gift.hint;
        modal(t.gift, el('strong', 'gain', `+${t.sparks(result.sparksGained)}`),
          el('p', '', t.streak(state.daily.streak)), ...(hint ? [el('p', 'hint', `${t.hint}: ${hint}`)] : []));
      } else {
        render(result.ending ? 'ending' : 'scene');
      }
    });
  }

  function copyButton(value: string) {
    return button(t.copy, () => {
      void request(async () => {
        const ok = await copy(value, root.querySelector('dialog') ?? root);
        if (!disposed) notify(ok ? t.copied : t.copyError);
      });
    }, 'secondary');
  }

  function promo(value: string) {
    return el('div', 'promo', el('code', '', value), copyButton(value));
  }

  function claim(kind: RewardKind) {
    void request(async () => {
      const { code } = await adapter.claim(kind);
      if (disposed) return;
      data = {
        ...data,
        codes: { ...data.codes, [kind]: code },
        rewards: { ...data.rewards, [kind]: 'claimed' },
      };
      render('hub', true);
      modal(t.promo, promo(code));
    });
  }

  function reward(kind: RewardKind) {
    const status = data.rewards[kind];
    const details = el('div', 'details', el('h3', '', t[kind]));
    const card = el('article', `reward ${status}`, icon(kind === 'basic' ? '🎁' : '💎', 'badge'), details);
    if (status === 'locked') {
      details.append(el('p', '', t.locked[kind]));
      card.append(icon('🔒', 'lock'));
    } else if (status === 'available') {
      details.append(button(t.claim, () => claim(kind), 'secondary'));
    } else {
      const code = data.codes?.[kind];
      details.append(code ? promo(code) : el('p', '', t.claimed));
      if (data.player.superuser) details.append(el('p', '', t.testCodeNote));
    }
    return card;
  }

  function share(text: string) {
    const url = data.config.inviteUrl;
    if (url) adapter.share(text, url);
  }

  function hub(body: HTMLElement) {
    const { config, content, state } = data;
    const active = config.campaignActive;
    const before = beforeStart(config);
    const n = state.endings.length;
    const total = content.endings.length;
    const progress = el('div', 'progress');
    for (let i = 0; i < total; i++) progress.append(el('i', i < n ? 'found' : ''));
    const panel = el('section', 'card quest',
      el('div', 'row', el('strong', '', t.endings(n, total)), button(t.gallery, () => render('gallery'), 'link', '›')),
      progress);
    if (active) {
      const resume = state.sceneId !== null;
      panel.append(button(resume ? t.resume : t.start, () => resume ? render('scene') : send({ type: 'start' }), 'primary wide', '→'));
      const available = config.day > 0 && state.daily.lastDate !== config.today;
      const daily = button(available ? t.gift : t.received, () => send({ type: 'claimDaily', day: config.day, date: config.today }),
        'daily wide', available ? '🎁' : '✓');
      daily.disabled = !available;
      panel.append(daily);
    } else if (before) {
      panel.append(el('p', '', t.soonText(formatDate(config.startDate))));
    } else {
      panel.append(el('p', '', t.runs(state.runs)));
    }
    body.append(panel);
    const kinds: RewardKind[] = ['basic', 'secret'];
    const visibleRewards = kinds.filter(kind => active || data.rewards[kind] === 'claimed');
    if (visibleRewards.length) {
      body.append(el('section', 'card rewards', el('h2', '', t.rewards), ...visibleRewards.map(reward)));
    }
    if (active) {
      const url = config.inviteUrl;
      if (url) {
        body.append(el('section', 'card friends', el('h2', '', t.invite), el('div', 'url', url),
            el('div', 'pair', copyButton(url), button(t.share, () => share(t.invitation), 'secondary'))));
      }
      const countdown = el('div', 'clock', clock(config.drawAt));
      timer = window.setInterval(() => { countdown.textContent = clock(config.drawAt); }, 1000);
      body.append(countdown);
    }
    if (before) {
      const startAt = `${config.startDate}T00:00:00+03:00`;
      const countdown = el('div', 'clock', clock(startAt, t.startsIn, t.soon));
      timer = window.setInterval(() => { countdown.textContent = clock(startAt, t.startsIn, t.soon); }, 1000);
      body.append(countdown);
    }
    body.append(el('div', 'pair',
      button(t.events, () => adapter.openUrl(`${config.cabinetUrl}/events`), 'secondary', '↗'),
      button(t.wheel, () => adapter.openUrl(`${config.cabinetUrl}/wheel`), 'secondary', '↗')));
    if (data.player.superuser) {
      body.append(el('p', 'test-note', t.testMode));
      body.append(button(t.reset, () => {
        void request(async () => {
          if (!adapter.reset) throw new Error('reset');
          data = await adapter.reset();
          result = undefined;
          render('hub', true);
          notify(t.resetDone);
        });
      }, 'secondary wide'));
    }
  }

  function story(body: HTMLElement) {
    const { state, content } = data;
    if (screen === 'scene') {
      const scene = content.scenes.find(item => item.id === state.sceneId)!;
      const meter = el('div', 'meter');
      for (const [key, symbol] of stats) {
        meter.append(el('div', '', icon(symbol), el('b', '', String(state.stats[key])), el('small', '', t.stats[key])));
      }
      body.append(el('section', 'card story', el('h1', '', scene.title), el('p', '', scene.text), meter));
      for (const choice of scene.choices) {
        const requires = choice.requires ?? {};
        if (state.secret < (requires.secret ?? 0) || stats.some(([key]) => state.stats[key] < (requires[key] ?? -Infinity))) continue;
        body.append(button(choice.label, () => send({ type: 'choose', choiceId: choice.id }), 'choice', '›'));
      }
    } else if (screen === 'ending' && result?.ending) {
      const { ending, newEnding, sparksGained } = result;
      const card = el('section', 'card story');
      if (newEnding) card.append(el('strong', 'ribbon', t.newEnding));
      card.append(el('h1', '', ending.title), el('p', '', ending.text), el('strong', 'gain', `+${t.sparks(sparksGained)}`));
      body.append(card);
      if (data.config.inviteUrl) body.append(button(t.share, () => share(t.shareEnding(ending.title)), 'primary', '↗'));
      body.append(el('div', 'pair', button(t.again, () => send({ type: 'start' }), 'secondary'), button(t.gallery, () => render('gallery'), 'secondary')));
    } else {
      body.append(el('h1', '', t.gallery));
      for (const ending of [...content.endings].sort((a, b) => a.rank - b.rank)) {
        const found = state.endings.includes(ending.id);
        body.append(el('article', 'card entry', icon(found ? '⭐' : '🔒'),
          el('div', '', el('h2', '', found ? ending.title : t.unknown),
            el('p', '', found ? ending.text : t.hints.get(ending.id) ?? t.fallback))));
      }
    }
    body.append(button(t.menu, () => render('hub'), 'link'));
  }

  function render(next: Screen, preserve = false) {
    window.clearInterval(timer);
    const { state, content, config } = data;
    // Забег мог закончиться на другом устройстве: сцены больше нет — показываем меню.
    if (next === 'scene' && !content.scenes.some(item => item.id === state.sceneId)) next = 'hub';
    screen = next;
    const sparks = el('strong', previousSparks !== state.sparks ? 'pulse' : '', icon('✨'), t.sparks(state.sparks));
    previousSparks = state.sparks;
    const sky = el('header', 'sky', el('div', 'row counters', sparks, el('strong', '', icon('🔥'), t.streak(state.daily.streak))));
    const body = el('div', 'body');
    if (next === 'hub') {
      const before = beforeStart(config);
      sky.append(el('h1', '', config.campaignActive ? content.title : before ? t.soon : t.over),
        el('p', '', config.campaignActive ? t.intro : before ? t.soonIntro : t.thanks));
      hub(body);
    } else story(body);
    sky.append(landscape());
    main.className = `page ${next}`;
    main.replaceChildren(sky, body);
    const heading = main.querySelector('h1')!;
    heading.tabIndex = -1;
    if (!preserve) {
      heading.focus({ preventScroll: true });
      if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
    }
  }

  function refresh() {
    if (!ready || busy || disposed || !needsRefresh(data.config.today)) return;
    void request(async () => {
      const fresh = await adapter.bootstrap();
      if (disposed) return;
      data = fresh;
      render(screen, true);
    });
  }

  bootstrap();
  const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', onVisibility);
  const refreshTimer = window.setInterval(refresh, 60000);
  return () => {
    disposed = true;
    window.clearInterval(timer);
    window.clearInterval(refreshTimer);
    window.clearTimeout(messageTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    root.remove();
  };
}
