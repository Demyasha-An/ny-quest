import type { Bootstrap, GameAdapter } from '../adapter/types.ts';
import { availableMoves, getHero, holds } from '../core/index.ts';
import type { BasicMove, EventResult, GameEvent, Reward } from '../core/types.ts';
import { heroPortrait, playerPortrait } from './heroes.ts';
import { illustration } from './illustrations.ts';
import { glyph } from './center-art.ts';
import { logo } from './logo.ts';
import { mountArcade } from './arcade.ts';
import { mountClicker } from './clicker.ts';
import { mountSubscription } from './subscription.ts';
import { mountRiddle } from './riddle.ts';
import { beforeStart, needsRefresh } from './refresh.ts';
import { t } from './strings.ts';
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

/** Иллюстрация из библиотеки: разметка статична, пользовательских данных в ней нет. */
function art(markup: string, cls = ''): Node {
  if (!markup) return document.createDocumentFragment();
  const box = el('div', cls ? `art ${cls}` : 'art');
  box.innerHTML = markup;
  box.setAttribute('aria-hidden', 'true');
  return box;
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

function progressBar(found: number, total: number) {
  const bar = el('div', 'progress');
  for (let i = 0; i < total; i++) bar.append(el('i', i < found ? 'found' : ''));
  return bar;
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

const tabs = { hub: t.hub, games: t.games, shop: t.store, profile: t.profile };
type Tab = keyof typeof tabs;
type Screen = Tab | 'battles' | 'duel' | 'arcade';
const parentTab: Record<Screen, Tab> = {
  hub: 'hub', games: 'games', shop: 'shop', profile: 'profile',
  battles: 'games', duel: 'games', arcade: 'games',
};
const moveIcons: Record<BasicMove, string> = {
  warmth: 'M12 2c1 6-7 7-7 13a7 7 0 0 0 14 0c0-3-1-5-3-7l-1 4c-3-2 1-6-3-10Z M10 21q-2-3 2-7 4 4 2 7',
  time: 'M5 3h14M5 21h14M7 3v3q0 3 5 6-5 3-5 6v3m10 0v-3q0-3-5-6 5-3 5-6V3M9 7h6m-5 11h4',
  wit: 'M9 17c0-4-4-3-4-8a7 7 0 0 1 14 0c0 5-4 4-4 8ZM10 21h4m-2-4v-5l-2-2m2 2 2-2',
};
const heroMood = { win: 'sad', lose: 'happy', tie: 'tie' } as const;
const playerMood = { win: 'happy', lose: 'sad', tie: 'tie' } as const;

export function mount(container: HTMLElement, adapter: GameAdapter): () => void {
  const main = el('div', 'page');
  const live = el('div', 'notice');
  live.setAttribute('aria-live', 'polite');
  const nav = el('nav', 'dock');
  nav.setAttribute('aria-label', t.navigation);
  const root = el('div', 'ny-game', main, nav, live);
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
  let pendingTap: Promise<void> | undefined;
  let previousSparks = 0;
  let cleanup: (() => void) | undefined;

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
    const controls = root.querySelectorAll('button:enabled:not(.ny-orb)');
    controls.forEach(b => b.setAttribute('disabled', ''));
    try {
      // Ответы содержат полный снимок: покупку, подарок и обновление начинаем после нажатий.
      if (pendingTap) await pendingTap;
      if (disposed) return;
      await task();
    } catch (error) {
      if (disposed) return;
      const e = error as { code?: string; error?: string; message?: string } | null;
      const code = e?.code ?? e?.error ?? e?.message ?? String(error);
      if (initial) {
        main.replaceChildren(el('section', 'splash', icon('☃'), el('h1', '', t.error), button(t.retry, bootstrap, 'primary')));
      } else if (code === 'pool_empty' || code === 'already_claimed' || code === 'subscription_required') {
        const fresh = await adapter.bootstrap().catch(() => null);
        if (fresh && !disposed) { data = fresh; render(screen, true); }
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
      data = { ...data, state, rewards, stock: response.stock ?? data.stock };
      result = response.result;
      if (event.type === 'duel' || event.type === 'round') {
        render('duel');
        if (event.type === 'round' && result.battle && !result.battle.nextStage) {
          reactToRound(result.battle.outcome ?? result.battle.round.outcome);
        }
      } else if (result.gift) {
        render('hub', true);
        modal(t.gift, el('strong', 'gain', `+${t.sparks(result.sparksGained)}`),
          el('p', '', t.streak(state.daily.streak)));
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

  function claim(rewardId: string) {
    void request(async () => {
      const { code, state, rewards, stock } = await adapter.claim(rewardId);
      if (disposed) return;
      data = { ...data, state, rewards, stock: stock ?? data.stock, codes: code ? { ...data.codes, [rewardId]: code } : data.codes };
      render('shop', true);
      const benefit = data.content.rewards.find(r => r.id === rewardId)?.benefit;
      if (benefit?.type === 'points') {
        modal(`+${benefit.value} тестовых баллов`, el('p', '', 'Баланс в кабинете не изменился.'));
        return;
      }
      modal(t.promo, promo(code), ...(testCodes() ? [el('p', 'hint', t.testCodeNote)] : []));
    });
  }

  function testCodes() {
    return Boolean(data.player.superuser || data.config.testCodes);
  }

  /** Награды выдаются только при активной подписке; тестовый аккаунт проверку не проходит. */
  function canClaimRewards() {
    return testCodes() || data.subscription?.status === 'active';
  }

  function rewardCard(reward: Reward) {
    const status = data.rewards[reward.id];
    const unlockedByCondition = !reward.when || holds(data.content, data.state, reward.when);
    const details = el('div', 'details',
      el('h3', '', reward.when ? reward.title : `${reward.title} · ${t.sparks(reward.price)}`),
      el('p', '', reward.description));
    const card = el('article', `reward ${status}`, icon(reward.icon, 'badge'), details);
    const stock = data.stock?.[reward.id];
    if (stock) details.append(el('strong', 'hint', `${stock.test ? 'Тест · ' : ''}Осталось ${stock.left} из ${stock.limit}`));
    if (status === 'claimed') {
      const code = data.codes?.[reward.id];
      details.append(code ? promo(code) : el('p', '', t.claimed));
      if (code && testCodes()) details.append(el('p', '', t.testCodeNote));
    } else if (stock?.left === 0) {
      details.append(el('p', '', t.soldOutAll));
    } else if (!canClaimRewards()) {
      details.append(el('p', '', data.subscription?.status === 'unavailable' ? t.subUnavailable : t.needSubscription));
      card.append(icon('🔒', 'lock'));
    } else if (reward.when && !unlockedByCondition) {
      details.append(el('p', '', reward.unlock ?? t.rewardLocked));
      card.append(icon('🔒', 'lock'));
    } else if (status === 'locked') {
      details.append(el('p', '', t.needSparks(Math.max(0, reward.price - data.state.sparks))));
      const bar = progressBar(Math.round(10 * Math.min(1, data.state.sparks / reward.price)), 10);
      bar.classList.add('mini');
      details.append(bar);
      card.append(icon('🔒', 'lock'));
    } else if (status === 'available') {
      details.append(button(reward.when ? t.take : t.buy(reward.price), () => claim(reward.id), 'secondary'));
    } else {
      details.append(el('p', '', t.soldOut));
    }
    return card;
  }

  function share(text: string) {
    const url = data.config.inviteUrl;
    if (url) adapter.share(text, url);
  }

  function arcadeReceived() {
    return data.state.auroraDay === data.config.today;
  }

  function hub(body: HTMLElement, sparks: HTMLElement) {
    const { config, content, state } = data;
    const active = config.campaignActive;
    const before = beforeStart(config);

    if (active) {
      cleanup = mountClicker(body, {
        count: state.clicker.count === 1000 && state.clicker.date !== config.today ? 0 : state.clicker.count,
        claimed: data.rewards['click-three'] === 'claimed',
        stock: data.stock?.['click-three'] ?? { limit: 50, left: 0, test: false },
        unlocked: state.clicker.unlocked,
        tap: async () => {
          if (busy || disposed || !main.contains(body)) throw new Error('busy');
          const sendTap = async () => {
            if (disposed) throw new Error('disposed');
            const response = await adapter.send({ type: 'tap', date: config.today, now: Date.now() });
            const { state, rewards } = response;
            if (!disposed) {
              data = { ...data, state, rewards, stock: response.stock ?? data.stock };
              if (previousSparks !== state.sparks) {
                sparks.replaceChildren(art(glyph('spark')), t.sparks(state.sparks));
                sparks.classList.add('pulse');
                previousSparks = state.sparks;
              }
            }
            return { count: state.clicker.count, unlocked: state.clicker.unlocked, stock: response.stock?.['click-three'] };
          };
          const tap = pendingTap ? pendingTap.then(sendTap) : sendTap();
          // Неудачное нажатие сообщаем кликеру, но не блокируем очередь.
          const settled = tap.then(() => {}, () => {});
          pendingTap = settled;
          try { return await tap; }
          finally { if (pendingTap === settled) pendingTap = undefined; }
        },
        shop: () => { if (!busy && !disposed && main.contains(body)) render('shop'); },
      });
      const available = content.daily.some(g => g.day === config.day) && state.daily.lastDate !== config.today;
      const daily = button(available ? t.gift : t.received, () => send({ type: 'claimDaily', day: config.day, date: config.today }),
        'daily wide');
      daily.prepend(art(glyph('gift'), 'daily-icon'));
      daily.append(el('strong', 'collect', available ? t.take : '✓'));
      daily.querySelector('span')?.append(el('small', '', available ? t.dailyInfo : t.collected));
      daily.disabled = !available;
      body.append(daily);
    } else {
      body.append(el('section', 'card identity', el('h2', '', before ? t.soon : t.over),
        el('p', '', before ? t.soonText(formatDate(config.startDate)) : t.thanks)));
    }
    body.append(el('div', 'row', el('h2', '', t.games), button(t.allGames, () => render('games'), 'link', '›')));
    const tiles = el('div', 'tiles');
    const aurora = button(t.arcade, () => render('arcade'), 'tile aurora');
    aurora.append(el('small', '', arcadeReceived() ? t.arcadeReceived : active ? t.arcadeShort : '30 с'));
    tiles.append(aurora);
    if (active && content.battles?.heroes.length) {
      const battles = button(t.battleShort, () => render(state.battle.duel ? 'duel' : 'battles'), 'tile arena');
      battles.append(el('small', '', state.battle.duel ? t.resumeDuel : t.duelInfo), art(illustration(content.battles.heroes[0]!.art)));
      tiles.append(battles);
    }
    body.append(tiles);
    if (active || before) {
      const at = before ? `${config.startDate}T00:00:00+03:00` : config.drawAt;
      const readClock = () => before ? clock(at, t.startsIn, t.soon) : clock(at);
      const countdown = el('div', 'clock', readClock());
      timer = window.setInterval(() => { countdown.textContent = readClock(); }, 1000);
      body.append(countdown);
    }
  }

  function shop(body: HTMLElement) {
    const { content, config: { campaignActive: active } } = data;
    const visibleRewards = content.rewards.filter(r => (active || data.rewards[r.id] === 'claimed')
      && (r.benefit?.type !== 'points' || data.player.superuser));
    if (!visibleRewards.length) return body.append(el('p', 'card', t.noRewards));
    const points = visibleRewards.reduce((sum, r) =>
      sum + (r.benefit?.type === 'points' && data.rewards[r.id] === 'claimed' ? r.benefit.value : 0), 0);
    const clickDay = visibleRewards.find(r => r.id === 'click-three');
    if (active && !canClaimRewards()) body.append(el('p', 'card test-note', t.subBanner));
    else if (active && data.config.testCodes && !data.player.superuser)
      body.append(el('p', 'card test-note', t.openAccess));
    if (clickDay) body.append(el('section', 'card rewards click-day', el('h2', '', t.clickDay), rewardCard(clickDay)));
    if (active) body.append(el('details', 'sources', el('summary', '', t.sources), el('p', '', t.earn)));
    for (const [kind, title] of [['days', 'Срок подписки'], ['devices', 'Устройства'],
      ['points', `Баллы · тестовый баланс: ${points}`], ['battle', 'Награды за битвы']] as const) {
      const items = visibleRewards.filter(r => r !== clickDay && (r.when ? 'battle' : r.benefit?.type ?? 'days') === kind);
      if (items.length) body.append(el('section', 'card rewards', el('h2', '', title), ...items.map(rewardCard)));
    }
  }

  function achievements(body: HTMLElement) {
      const { content, state } = data;
      const badges = el('div', 'badges');
      for (const achievement of content.achievements) {
        const owned = state.achievements.includes(achievement.id);
        badges.append(el('div', `badge-item ${owned ? 'owned' : 'locked'}`,
          icon(achievement.icon, 'mark'),
          el('strong', '', achievement.title),
          el('small', '', achievement.description),
          el('small', '', `+${t.sparks(achievement.sparks)}`)));
      }
      body.append(el('section', 'card achievements',
        el('h2', '', t.achievements),
        el('p', '', t.achievementsCount(state.achievements.length, content.achievements.length)),
        badges));
  }

  function games(body: HTMLElement) {
    const { state, content, config } = data;
    body.append(el('section', 'card game-info aurora', el('h2', '', t.arcade),
      el('p', '', config.campaignActive ? t.arcadeInfo : t.arcadePractice),
      ...(arcadeReceived() ? [el('strong', 'arcade-earned', t.arcadeReceived)] : []),
      button(t.play, () => render('arcade'), 'primary', '→')));
    if (config.campaignActive && content.battles?.heroes.length) {
      const { battle } = state;
      body.append(el('section', 'card battles',
        el('h2', '', t.battles),
        el('p', '', t.battlePrizes),
        el('p', 'battle-stats', t.battleStats(battle.wins, battle.heroes.length, content.battles.heroes.length, battle.streak)),
        button(battle.duel ? t.resumeDuel : t.toBattles, () => render(battle.duel ? 'duel' : 'battles'), 'secondary wide')));
    }
    mountRiddle(body, data.config.today, data.player.id);
  }

  function profile(body: HTMLElement) {
    const { config, state, player } = data;
    body.append(el('section', 'card identity', el('strong', '', player.name),
      el('p', '', t.earned(state.earned)), el('p', '', t.streak(state.daily.streak))));
    mountSubscription(body, data.config.cabinetUrl, adapter);
    if (config.campaignActive) {
      const url = config.inviteUrl;
      if (url) {
        body.append(el('section', 'card friends', el('h2', '', t.invite),
          el('p', 'hint', t.friendBonus(data.content.sparks.invited, data.content.sparks.referral)), el('div', 'url', url),
          el('div', 'pair', copyButton(url), button(t.share, () => share(t.invitation), 'secondary'))));
      }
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
    achievements(body);
  }

  function battlesScreen(body: HTMLElement) {
    const { content, state, config } = data;
    const { rules, heroes, cup } = content.battles;
    const { battle } = state;
    const today = battle.day === config.today ? battle.today : 0;
    const limited = today >= rules.dailyLimit;
    const info = el('section', 'card battle-info',
      el('p', 'prizes', t.battlePrizes),
      el('small', '', `${t.battleLimit(today, rules.dailyLimit)} · Серия: ${battle.streak}`));
    if (battle.duel) info.append(button(t.resumeDuel, () => render('duel'), 'primary wide'));
    else if (limited) info.append(el('small', '', t.errors.get('daily_limit')!));
    if (battle.best >= 3 || battle.cup) info.append(button(t.shop, () => render('shop'), 'secondary wide', '→'));
    const left = heroes.filter(hero => !battle.heroes.includes(hero.id)).length;
    const first = cup[0];
    if (battle.cup) info.append(el('strong', 'cup-won', t.cupWon));
    else if (!left && first && !battle.duel && !limited) {
      info.append(button(t.cupStart, () => send({ type: 'duel', heroId: first, mode: 'cup', date: config.today }), 'primary wide'));
    }
    const list = el('section', 'hero-list');
    for (const hero of heroes) {
      const won = battle.heroes.includes(hero.id);
      const card = el('article', 'card hero-card', art(heroPortrait(hero.id, 'idle'), 'portrait'),
        el('h2', '', hero.name), el('small', 'style', t.style(hero.style)),
        won ? el('small', 'trophy', icon(hero.trophyIcon), ` ${hero.trophy}`) : el('small', '', t.trophyLocked));
      if (!battle.duel) {
        const challenge = button(t.challenge,
          () => send({ type: 'duel', heroId: hero.id, mode: 'duel', date: config.today }), 'primary wide');
        challenge.setAttribute('aria-label', `${t.challenge}: ${hero.name}`);
        challenge.disabled = limited;
        card.append(challenge);
      }
      list.append(card);
    }
    body.append(info, list);
    if (left) body.append(el('p', 'hint', t.cupLocked(left)));
    if (config.inviteUrl) body.append(button(t.challengeFriend, () => share(t.challengeText), 'secondary wide', '↗'));
    body.append(button(t.toGames, () => render('games'), 'link'));
  }

  function reactToRound(outcome: keyof typeof playerMood) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [player, rival] = main.querySelectorAll('.fighters .portrait');
    if (!player || !rival) return;
    const winner = outcome === 'win' ? player : rival;
    const loser = outcome === 'win' ? rival : player;
    player.classList.add('is-attack');
    if (outcome === 'tie') {
      player.classList.add('is-tie');
      rival.classList.add('is-tie');
    } else {
      winner.classList.add('is-win');
      loser.classList.add('is-hit', 'is-lose');
    }
    // Each render owns its nodes; a quick next move can safely replace this pair.
    window.setTimeout(() => {
      for (const fighter of [player, rival]) {
        fighter.classList.remove('is-attack', 'is-hit', 'is-win', 'is-lose', 'is-tie');
      }
    }, 680);
  }

  function fighters(id: string, outcome?: keyof typeof playerMood) {
    return el('div', 'fighters',
      art(playerPortrait(outcome ? playerMood[outcome] : 'idle'), 'portrait'),
      art(heroPortrait(id, outcome ? heroMood[outcome] : 'idle'), 'portrait'));
  }

  function duelScreen(body: HTMLElement) {
    const { content, state, config } = data;
    const { rules, cup } = content.battles;
    const duel = state.battle.duel;
    const battle = result?.battle;
    const hero = getHero(content, duel?.heroId ?? battle?.heroId ?? null);
    if (!hero) return;
    const back = button(t.toBattles, () => render('battles'), 'secondary');
    const gain = `+${t.sparks(result?.sparksGained ?? 0)}`;
    if (!duel && battle?.finished && battle.outcome) {
      const { outcome, round, mode } = battle;
      const summary = el('section', 'card duel-result',
        el('h2', '', battle.cup ? t.cupWon : t.outcome[outcome]),
        el('strong', 'score', t.score(round.mineWins, round.theirsWins, hero.name)),
        fighters(hero.id, outcome),
        el('p', 'reply', t.reply(hero.id, outcome)), el('small', '', t.roundLine(round)),
        el('strong', 'gain', gain));
      if (outcome === 'win') summary.append(el('p', 'trophy', icon(hero.trophyIcon), ` ${hero.trophy}`));
      const heroId = mode === 'cup' ? cup[0] ?? hero.id : hero.id;
      const again = button(t.againDuel, () => send({ type: 'duel', heroId, mode, date: config.today }), 'primary');
      again.disabled = state.battle.day === config.today && state.battle.today >= rules.dailyLimit;
      body.append(summary, el('div', 'pair', again, back));
      if (again.disabled) body.append(el('p', 'hint', t.errors.get('daily_limit')!));
      if (battle.cup || state.battle.streak >= 3) body.append(button(t.shop, () => render('shop'), 'secondary wide', '→'));
    } else if (duel) {
      const last = duel.log.at(-1);
      const card = el('section', 'card duel-stage');
      if (duel.mode === 'cup') card.append(el('small', 'stage',
        (battle?.nextStage ? `${t.nextStage} · ${gain} · ` : '') + t.stage(duel.stage + 1, cup.length)));
      card.append(el('strong', 'score', t.score(duel.wins, duel.losses, hero.name)),
        el('small', '', t.battleRules(rules.winsNeeded, rules.rounds)),
        fighters(hero.id, last?.outcome),
        el('p', 'reply', last ? t.reply(hero.id, last.outcome) : t.firstMove));
      if (last) card.append(el('small', '', `${t.roundOutcome[last.outcome]} · ${t.roundLine(last)}`));
      const moves = el('div', 'moves');
      for (const move of availableMoves(duel)) {
        const action = button(t.moveLabel[move], () => send({ type: 'round', move }), `move ${move}`);
        action.prepend(art(`<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${moveIcons[move]}"/></svg>`));
        action.append(el('small', '', t.beats[move]));
        moves.append(action);
      }
      body.append(card, moves, back);
    }
    if (result?.achievements.length) {
      const fresh = el('section', 'card fresh', el('h2', '', t.newAchievement));
      for (const achievement of result.achievements) {
        fresh.append(el('div', 'badge-item', icon(achievement.icon, 'mark'),
          el('strong', '', achievement.title), el('small', '', `+${t.sparks(achievement.sparks)}`)));
      }
      body.append(fresh);
    }
  }

  function render(next: Screen, preserve = false) {
    if (pendingTap) {
      void request(async () => render(next, preserve));
      return;
    }
    cleanup?.();
    cleanup = undefined;
    window.clearInterval(timer);
    const { state, content, config } = data;
    if (!config.campaignActive && (next === 'battles' || next === 'duel')) next = 'hub';
    if (next === 'duel') {
      const duel = state.battle.duel;
      if (duel) {
        if (!getHero(content, duel.heroId)) next = 'battles';
      } else if (!(result?.battle?.finished && getHero(content, result.battle.heroId))) {
        next = 'battles';
      }
    }
    screen = next;

    const sparks = el('strong', previousSparks !== state.sparks ? 'pulse' : '', art(glyph('spark')), t.sparks(state.sparks));
    previousSparks = state.sparks;
    const streak = el('strong', '', art(glyph('flame')), String(state.daily.streak));
    streak.setAttribute('aria-label', t.streak(state.daily.streak));
    streak.title = t.streak(state.daily.streak);
    const sky = el('header', 'sky', el('div', 'row counters',
      el('div', 'brand', art(logo), el('div', '', 'd3mvpn', el('small', '', data.player.superuser ? t.test : t.center))),
      sparks, streak));
    const body = el('div', 'body');
    if (next === 'hub') sky.append(el('h1', 'sr', `${t.center} · d3mvpn`));
    else if (next === 'arcade') sky.append(el('h1', 'sr', t.arcade));
    else if (next === 'games' || next === 'shop' || next === 'profile') {
      sky.append(el('h1', '', next === 'shop' ? t.shop : tabs[next]));
      ({ games, shop, profile })[next](body);
    } else if (next === 'battles') {
      sky.append(el('h1', '', t.battles), el('p', '', t.battlesIntro(content.battles.rules.win)));
      battlesScreen(body);
    } else if (next === 'duel') {
      const hero = getHero(content, state.battle.duel?.heroId ?? result?.battle?.heroId ?? null);
      sky.append(el('h1', 'sr', hero?.name ?? t.battles));
      duelScreen(body);
    }
    nav.replaceChildren(...(Object.keys(tabs) as Tab[]).map(tab => {
      const item = button(tabs[tab], () => render(tab), 'tab');
      item.prepend(art(glyph(tab)));
      if (tab === parentTab[next]) item.setAttribute('aria-current', 'page');
      return item;
    }));
    main.className = `page ${next}`;
    main.replaceChildren(sky, body);
    if (next === 'hub') hub(body, sparks);
    if (next === 'arcade') {
      const syncRound = async (event: GameEvent) => {
        if (busy || disposed) throw new Error('busy');
        busy = true;
        try {
          const response = await adapter.send(event);
          data = { ...data, state: response.state, rewards: response.rewards };
          sparks.replaceChildren(art(glyph('spark')), t.sparks(response.state.sparks));
          previousSparks = response.state.sparks;
          return response.state;
        } finally {
          busy = false;
        }
      };
      cleanup = mountArcade(body, () => render('games'), data.player.id, {
        claimed: arcadeReceived() || !config.campaignActive,
        start: async () => {
          const state = await syncRound({ type: 'auroraStart', date: config.today, now: Date.now(),
            seed: crypto.getRandomValues(new Uint32Array(1))[0]! });
          if (!state.auroraRound) throw new Error('bad_round');
          return state.auroraRound.seed;
        },
        finish: async (seed, hits) => {
          await syncRound({ type: 'auroraFinish', date: config.today, now: Date.now(), seed, hits });
        },
      });
    }
    const heading = main.querySelector('h1');
    if (heading) {
      heading.tabIndex = -1;
      if (!preserve) {
        heading.focus({ preventScroll: true });
        if (root.getBoundingClientRect().top < 0) root.scrollIntoView();
      }
    }
  }

  function refresh() {
    if (!ready || busy || disposed || screen === 'arcade' || !needsRefresh(data.config.today)) return;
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
    cleanup?.();
    window.clearInterval(timer);
    window.clearInterval(refreshTimer);
    window.clearTimeout(messageTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    root.remove();
  };
}
