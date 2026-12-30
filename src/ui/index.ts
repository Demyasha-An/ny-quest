import type { Bootstrap, GameAdapter } from '../adapter/types.ts';
import { availableMoves, getHero, holds, questStatuses, unlocked } from '../core/index.ts';
import type { EventResult, GameEvent, Hero, Move, Quest, Reward, RoundLog, StatKey } from '../core/types.ts';
import { headerScene, illustration } from './illustrations.ts';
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

type Screen = 'hub' | 'quest' | 'scene' | 'ending' | 'gallery' | 'battles' | 'duel';
const stats: [StatKey, string][] = [['warmth', '🔥'], ['time', '⏳'], ['wit', '💡']];
const moveIcons: Record<Move, string> = { warmth: '🔥', time: '⏳', wit: '💡', signature: '⭐' };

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
  let currentQuestId: string | null = null;
  let previousSparks = 0;

  const questOf = (id: string | null): Quest | null => data.content.quests.find(quest => quest.id === id) ?? null;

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
      if (event.type === 'start') currentQuestId = event.questId;
      if (event.type === 'duel' || event.type === 'round') {
        render('duel');
      } else if (result.gift) {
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

  function claim(rewardId: string) {
    void request(async () => {
      const { code, state, rewards } = await adapter.claim(rewardId);
      if (disposed) return;
      data = { ...data, state, rewards, codes: { ...data.codes, [rewardId]: code } };
      render('hub', true);
      modal(t.promo, promo(code), ...(data.player.superuser ? [el('p', 'hint', t.testCodeNote)] : []));
    });
  }

  function rewardCard(reward: Reward) {
    const status = data.rewards[reward.id];
    const unlockedByCondition = !reward.when || holds(data.content, data.state, reward.when);
    const details = el('div', 'details',
      el('h3', '', reward.when ? reward.title : `${reward.title} · ${t.sparks(reward.price)}`),
      el('p', '', reward.description));
    const card = el('article', `reward ${status}`, icon(reward.icon, 'badge'), details);
    if (reward.when && !unlockedByCondition) {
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
    } else if (status === 'claimed') {
      const code = data.codes?.[reward.id];
      details.append(code ? promo(code) : el('p', '', t.claimed));
      if (data.player.superuser) details.append(el('p', '', t.testCodeNote));
    } else {
      details.append(el('p', '', t.soldOut));
    }
    return card;
  }

  function share(text: string) {
    const url = data.config.inviteUrl;
    if (url) adapter.share(text, url);
  }

  function openQuest(id: string) {
    currentQuestId = id;
    render('quest');
  }

  function hub(body: HTMLElement) {
    const { config, content, state } = data;
    const active = config.campaignActive;
    const before = beforeStart(config);

    if (active) {
      const available = config.day > 0 && state.daily.lastDate !== config.today;
      const daily = button(available ? t.gift : t.received, () => send({ type: 'claimDaily', day: config.day, date: config.today }),
        'daily wide', available ? '🎁' : '✓');
      daily.disabled = !available;
      body.append(el('section', 'card quest', daily));
    } else if (before) {
      body.append(el('section', 'card quest', el('p', '', t.soonText(formatDate(config.startDate)))));
    } else {
      body.append(el('section', 'card quest', el('p', '', t.runs(state.runs))));
    }

    const visibleRewards = content.rewards.filter(reward => active || data.rewards[reward.id] === 'claimed');
    if (visibleRewards.length) {
      body.append(el('section', 'card rewards', el('h2', '', t.shop), ...visibleRewards.map(rewardCard)));
    }

    if (active) {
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

    const all = questStatuses(content, state);
    const list = el('section', 'card quests', el('h2', '', t.quests));
    content.quests.forEach((quest, index) => {
      const status = all[index]!;
      const previous = content.quests[index - 1];
      const resume = status.unlocked && state.questId === quest.id && state.sceneId !== null;
      const row = button('', () => openQuest(quest.id), status.unlocked ? 'quest-row' : 'quest-row locked');
      row.disabled = !status.unlocked;
      row.append(
        art(illustration(quest.cover), 'art-thumb'),
        el('span', 'details',
          el('strong', '', quest.title),
          el('small', '', !status.unlocked
            ? t.questLocked(previous?.title ?? '')
            : resume ? `${t.resume} · ${t.endings(status.found, status.total)}` : t.endings(status.found, status.total))),
        icon(status.unlocked ? '›' : '🔒'),
      );
      list.append(row);
    });
    body.append(list);

    if (active) {
      const { battle } = state;
      body.append(el('section', 'card battles',
        el('h2', '', t.battles),
        el('p', 'battle-stats', t.battleStats(battle.wins, battle.heroes.length, content.battles.heroes.length, battle.streak)),
        button(battle.duel ? t.resumeDuel : t.toBattles, () => render(battle.duel ? 'duel' : 'battles'), 'primary wide', battle.duel ? '⚔️' : '🏆')));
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
          currentQuestId = null;
          render('hub', true);
          notify(t.resetDone);
        });
      }, 'secondary wide'));
    }
  }

  function questScreen(body: HTMLElement, quest: Quest) {
    const status = questStatuses(data.content, data.state).find(item => item.id === quest.id)!;
    const resume = data.state.questId === quest.id && data.state.sceneId !== null;
    body.append(el('section', 'card story',
      art(illustration(quest.cover)),
      progressBar(status.found, status.total),
      el('strong', 'gain', t.endings(status.found, status.total)),
      ...(status.completed ? [el('p', 'hint', t.questDone)] : [])));
    body.append(button(resume ? t.resume : t.start, () => resume ? render('scene') : send({ type: 'start', questId: quest.id }), 'primary wide', '→'));
    body.append(el('div', 'pair', button(t.gallery, () => render('gallery'), 'secondary'), button(t.toQuests, () => render('hub'), 'secondary')));
  }

  function story(body: HTMLElement) {
    const { state } = data;
    const quest = questOf(currentQuestId);
    if (!quest) return;
    if (screen === 'scene') {
      const scene = quest.scenes.find(item => item.id === state.sceneId);
      if (!scene) return;
      const meter = el('div', 'meter');
      for (const [key, symbol] of stats) {
        meter.append(el('div', '', icon(symbol), el('b', '', String(state.stats[key])), el('small', '', t.stats[key])));
      }
      body.append(el('section', 'card story', art(illustration(scene.art)), el('h1', '', scene.title), el('p', '', scene.text), meter));
      const secret = state.quests[quest.id]?.secret ?? 0;
      for (const choice of scene.choices) {
        if (!unlocked(choice, state.stats, secret)) continue;
        body.append(button(choice.label, () => send({ type: 'choose', choiceId: choice.id }), 'choice', '›'));
      }
      body.append(button(t.back, () => render('quest'), 'link'));
    } else if (screen === 'ending' && result?.ending) {
      const { ending, newEnding, sparksGained, questCompleted, unlockedQuest, achievements } = result;
      const card = el('section', 'card story', art(illustration(ending.art)));
      if (newEnding) card.append(el('strong', 'ribbon', t.newEnding));
      card.append(el('h1', '', ending.title), el('p', '', ending.text), el('strong', 'gain', `+${t.sparks(sparksGained)}`));
      if (questCompleted) card.append(el('p', 'hint', t.questDone));
      if (unlockedQuest) card.append(el('p', 'hint', t.unlocked(questOf(unlockedQuest)?.title ?? '')));
      body.append(card);
      if (achievements.length > 0) {
        const fresh = el('section', 'card fresh', el('h2', '', t.newAchievement));
        for (const achievement of achievements) {
          fresh.append(el('div', 'badge-item',
            icon(achievement.icon, 'mark'),
            el('strong', '', achievement.title),
            el('small', '', `+${t.sparks(achievement.sparks)}`)));
        }
        body.append(fresh);
      }
      if (data.config.inviteUrl) body.append(button(t.share, () => share(t.shareEnding(ending.title)), 'primary', '↗'));
      body.append(el('div', 'pair', button(t.again, () => send({ type: 'start', questId: quest.id }), 'secondary'), button(t.gallery, () => render('gallery'), 'secondary')));
      body.append(button(t.toQuests, () => render('hub'), 'link'));
    } else {
      body.append(el('h1', '', t.gallery));
      for (const ending of [...quest.endings].sort((a, b) => a.rank - b.rank)) {
        const found = state.endings.includes(ending.id);
        body.append(el('article', 'card entry', found ? art(illustration(ending.art), 'art-thumb') : icon('🔒'),
          el('div', '', el('h2', '', found ? ending.title : t.unknown),
            el('p', '', found ? ending.text : ending.secret ? t.secretHint : t.hints.get(ending.id) ?? t.fallback))));
      }
      body.append(button(t.back, () => render('quest'), 'link'));
    }
  }

  function heroLine(hero: Hero, move: Move) {
    return move === 'signature' ? hero.signature.name : hero.moves[move];
  }

  function battlesScreen(body: HTMLElement) {
    const { content, state, config } = data;
    const { rules, heroes, cup } = content.battles;
    const duel = state.battle.duel;
    const today = state.battle.day === config.today ? state.battle.today : 0;
    const info = el('section', 'card battle-info',
      el('p', '', t.battleRules),
      el('p', 'hint', t.battleLimit(today, rules.dailyLimit)));
    if (duel) info.append(button(t.resumeDuel, () => render('duel'), 'primary wide', '⚔️'));
    body.append(info);

    const list = el('section', 'card battles');
    for (const hero of heroes) {
      const won = state.battle.heroes.includes(hero.id);
      const details = el('div', 'details',
        el('strong', '', hero.name),
        el('small', '', t.style[hero.style]),
        won
          ? el('small', 'trophy', icon(hero.trophyIcon), `${hero.trophy} · ${hero.title}`)
          : el('small', 'trophy locked', t.trophyLocked));
      const row = el('article', `hero-row${won ? ' won' : ''}`, art(illustration(hero.art), 'art-thumb'), details);
      if (!duel) {
        const enough = state.sparks >= rules.entry;
        const challenge = button(
          enough ? t.challenge(rules.entry) : t.needSparks(rules.entry - state.sparks),
          () => send({ type: 'duel', heroId: hero.id, mode: 'duel', date: config.today }),
          'secondary');
        challenge.disabled = !enough;
        row.append(challenge);
      }
      list.append(row);
    }
    body.append(list);

    const allWon = heroes.length > 0 && heroes.every(hero => state.battle.heroes.includes(hero.id));
    const left = heroes.filter(hero => !state.battle.heroes.includes(hero.id)).length;
    const cupBlock = el('section', 'card cup');
    if (state.battle.cup) {
      cupBlock.append(el('p', 'cup-won', icon('🏆'), t.cupWon));
    } else if (allWon) {
      const first = cup[0];
      if (first && !duel) {
        const enough = state.sparks >= rules.cupEntry;
        const start = button(t.cupStart(rules.cupEntry),
          () => send({ type: 'duel', heroId: first, mode: 'cup', date: config.today }), 'primary wide', '🏆');
        start.disabled = !enough;
        cupBlock.append(start);
        if (!enough) cupBlock.append(el('p', 'hint', t.needSparks(rules.cupEntry - state.sparks)));
      }
    } else {
      cupBlock.append(el('p', '', t.cupLocked(left)));
    }
    if (cupBlock.childElementCount) body.append(cupBlock);

    if (config.inviteUrl) {
      body.append(el('section', 'card friends',
        el('h2', '', t.challengeFriend),
        el('p', '', t.friendBonus(content.sparks.invited, content.sparks.referral)),
        button(t.share, () => share(t.challengeText), 'secondary wide', '↗')));
    }

    body.append(button(t.toQuests, () => render('hub'), 'link'));
  }

  function duelScreen(body: HTMLElement) {
    const { content, state, config } = data;
    const { rules, cup } = content.battles;
    const duel = state.battle.duel;
    const battle = result?.battle ?? null;
    const activeHero = duel ? getHero(content, duel.heroId) : null;
    const resultHero = battle ? getHero(content, battle.heroId) : null;
    const finished = !!battle?.finished && !duel;
    const wrap = el('div', 'duel');

    if (battle?.finished && resultHero) {
      const outcome = battle.outcome ?? 'tie';
      const summary = el('section', finished ? 'card duel-hero duel-result' : 'card duel-result',
        ...(finished ? [art(illustration(resultHero.art)), el('h2', '', resultHero.name)] : []),
        el('strong', `ribbon outcome ${outcome}`, t.outcome[outcome]),
        el('p', '', outcome === 'win' ? resultHero.win : outcome === 'lose' ? resultHero.lose : resultHero.tie),
        el('strong', 'gain', `+${t.sparks(result?.sparksGained ?? 0)}`));
      wrap.append(summary);
      if (result?.achievements.length) {
        const fresh = el('section', 'card fresh', el('h2', '', t.newAchievement));
        for (const achievement of result.achievements) {
          fresh.append(el('div', 'badge-item',
            icon(achievement.icon, 'mark'),
            el('strong', '', achievement.title),
            el('small', '', `+${t.sparks(achievement.sparks)}`)));
        }
        wrap.append(fresh);
      }
    }

    if (finished && battle) {
      const cupMode = battle.mode === 'cup';
      const againHeroId = cupMode ? cup[0] ?? battle.heroId : battle.heroId;
      const price = cupMode ? rules.cupEntry : rules.entry;
      const again = button(t.againDuel,
        () => send({ type: 'duel', heroId: againHeroId, mode: battle.mode, date: config.today }), 'primary', '⚔️');
      again.disabled = state.sparks < price;
      wrap.append(el('div', 'pair', again, button(t.toBattles, () => render('battles'), 'secondary')));
      if (config.inviteUrl) {
        wrap.append(button(t.challengeFriend, () => share(t.challengeText), 'secondary wide', '↗'));
      }
      body.append(wrap);
      return;
    }

    if (!duel || !activeHero) return;

    if (battle?.nextStage) wrap.append(el('p', 'stage-note', t.nextStage));

    const lastRound: RoundLog | null = duel.log[duel.log.length - 1] ?? (battle && !battle.nextStage ? battle.round : null);
    const card = el('section', 'card duel-hero',
      art(illustration(activeHero.art)),
      el('h2', '', activeHero.name),
      ...(duel.mode === 'cup' ? [el('p', 'stage', t.stage(duel.stage + 1, cup.length))] : []),
      el('div', 'hearts',
        el('span', 'hearts-mine', t.hearts(Math.max(0, Math.min(rules.hearts, duel.hearts)))),
        el('span', 'hearts-theirs', t.hearts(Math.max(0, Math.min(rules.hearts, duel.theirs))))),
      el('p', 'charge', t.charge(duel.charge)));
    if (lastRound) {
      card.append(el('div', 'round-log',
        el('p', `outcome ${lastRound.outcome}`,
          t.roundLine(lastRound.round, t.moveLabel(lastRound.mine), heroLine(activeHero, lastRound.theirs), t.outcome[lastRound.outcome]))));
    }
    wrap.append(card);

    const moves = el('div', 'moves');
    for (const move of availableMoves(duel)) {
      moves.append(button(t.moveLabel(move), () => send({ type: 'round', move }),
        move === 'signature' ? 'move move-signature' : 'move', moveIcons[move]));
    }
    wrap.append(moves, button(t.leaveDuel, () => render('battles'), 'secondary wide'));
    body.append(wrap);
  }

  function render(next: Screen, preserve = false) {
    window.clearInterval(timer);
    const { state, content, config } = data;
    const quest = questOf(currentQuestId);
    // Состояние могло измениться на другом устройстве: сверяем с тем, что есть на экране.
    if ((next === 'quest' || next === 'gallery') && !quest) next = 'hub';
    if (next === 'scene' && (!quest || state.questId !== quest.id || !quest.scenes.some(item => item.id === state.sceneId))) {
      next = quest ? 'quest' : 'hub';
    }
    if (next === 'ending' && (!quest || !result?.ending || !quest.endings.some(item => item.id === result?.ending?.id))) {
      next = quest ? 'quest' : 'hub';
    }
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

    const sparks = el('strong', previousSparks !== state.sparks ? 'pulse' : '', icon('✨'), t.sparks(state.sparks));
    previousSparks = state.sparks;
    const sky = el('header', 'sky', el('div', 'row counters', sparks, el('strong', '', icon('🔥'), t.streak(state.daily.streak))));
    const body = el('div', 'body');
    if (next === 'hub') {
      const before = beforeStart(config);
      sky.append(el('h1', '', config.campaignActive ? content.title : before ? t.soon : t.over),
        el('p', '', config.campaignActive ? t.intro : before ? t.soonIntro : t.thanks));
      hub(body);
    } else if (next === 'quest' && quest) {
      sky.append(el('h1', '', quest.title), el('p', '', quest.description));
      questScreen(body, quest);
    } else if (next === 'battles') {
      sky.append(el('h1', '', t.battles), el('p', '', t.battlesIntro));
      battlesScreen(body);
    } else if (next === 'duel') {
      const hero = getHero(content, state.battle.duel?.heroId ?? result?.battle?.heroId ?? null);
      sky.append(el('h1', '', hero?.name ?? t.battles), el('p', '', hero?.intro || t.battleRules));
      duelScreen(body);
    } else story(body);
    sky.append(art(headerScene(), 'art-head'));
    main.className = `page ${next}`;
    main.replaceChildren(sky, body);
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
