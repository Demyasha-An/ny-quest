import { unlocked } from './engine.ts';
import type { Choice, Content, Quest, Scene, Stats } from './types.ts';

const ID = /^[a-z][a-z0-9-]{1,39}$/;
const ENDING_ID = /^[a-z][a-z0-9_-]{1,47}$/;
const TEXT = /^(?=.*\S)[^\p{Cc}]+$/u;
const STATS = ['warmth', 'time', 'wit'] as const;

const LIMIT = { title: 64, description: 200, sceneText: 400, choice: 70, endingText: 320, hint: 200, art: 40, icon: 8 };

function text(value: unknown, max: number): boolean {
  return typeof value === 'string' && value.length <= max && TEXT.test(value);
}

function whole(value: unknown, min: number, max: number): boolean {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

interface Found {
  deadEnds: Set<string>;
  endings: Set<string>;
  secretWithoutChain: Set<string>;
}

/** Полный перебор доступных выборов: тупики, достижимость концовок, секрет без цепочки. */
function explore(quest: Quest): Found {
  const found: Found = { deadEnds: new Set(), endings: new Set(), secretWithoutChain: new Set() };
  const start = quest.scenes.find(scene => scene.id === quest.start);
  if (!start) return found;
  const seen = new Set<string>();
  const stack: { scene: Scene; stats: Stats; secret: number; chain: boolean }[] = [
    { scene: start, stats: { warmth: 0, time: 0, wit: 0 }, secret: 0, chain: false },
  ];
  while (stack.length) {
    const current = stack.pop()!;
    const key = `${current.scene.id}|${current.stats.warmth}|${current.stats.time}|${current.stats.wit}|${current.secret}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const available = current.scene.choices.filter(choice => unlocked(choice, current.stats, current.secret));
    if (!available.length) {
      found.deadEnds.add(current.scene.id);
      continue;
    }
    for (const choice of available) {
      const stats: Stats = {
        warmth: current.stats.warmth + (choice.effects.warmth ?? 0),
        time: current.stats.time + (choice.effects.time ?? 0),
        wit: current.stats.wit + (choice.effects.wit ?? 0),
      };
      const secret = choice.secretStep !== undefined && choice.secretStep > current.secret ? choice.secretStep : current.secret;
      const chain = current.chain || choice.secretStep !== undefined;
      const ending = quest.endings.find(item => item.id === choice.next);
      if (ending) {
        found.endings.add(ending.id);
        if (ending.secret && !chain) found.secretWithoutChain.add(ending.id);
      } else {
        const scene = quest.scenes.find(item => item.id === choice.next);
        if (scene) stack.push({ scene, stats, secret, chain });
      }
    }
  }
  return found;
}

function validateQuest(quest: Quest, at: string, endingIds: Set<string>, fail: (path: string, message: string) => void): boolean {
  if (!ID.test(quest.id)) fail(at, `id квеста должен быть вида ${ID}`);
  if (!text(quest.title, LIMIT.title)) fail(at, `title: нужен текст до ${LIMIT.title} знаков`);
  if (!text(quest.description, LIMIT.description)) fail(at, `description: нужен текст до ${LIMIT.description} знаков`);
  if (!text(quest.cover, LIMIT.art)) fail(at, 'cover: нужен ключ иллюстрации');
  if (!Array.isArray(quest.scenes) || !Array.isArray(quest.endings)) {
    fail(at, 'нужны массивы scenes и endings');
    return false;
  }
  if (!quest.scenes.length || quest.scenes.length > 16) fail(at, 'сцен должно быть от 1 до 16');
  if (!quest.endings.length || quest.endings.length > 8) fail(at, 'концовок должно быть от 1 до 8');

  const sceneIds = new Set(quest.scenes.map(scene => scene.id));
  if (sceneIds.size !== quest.scenes.length) fail(at, 'повторные id сцен');
  const targets = new Set<string>([...sceneIds, ...quest.endings.map(ending => ending.id)]);
  const choiceIds = new Set<string>();
  const steps = new Set<number>();

  quest.scenes.forEach((scene, index) => {
    const sAt = `${at}.scenes[${index}](${scene.id})`;
    if (!ID.test(scene.id)) fail(sAt, `id сцены должен быть вида ${ID}`);
    if (!text(scene.title, LIMIT.title)) fail(sAt, `title: нужен текст до ${LIMIT.title} знаков`);
    if (!text(scene.text, LIMIT.sceneText)) fail(sAt, `text: нужен текст до ${LIMIT.sceneText} знаков`);
    if (!text(scene.art, LIMIT.art)) fail(sAt, 'art: нужен ключ иллюстрации');
    if (!Array.isArray(scene.choices) || scene.choices.length < 2 || scene.choices.length > 6) {
      fail(sAt, 'выборов должно быть от 2 до 6');
      return;
    }
    scene.choices.forEach((choice: Choice, choiceIndex) => {
      const cAt = `${sAt}.choices[${choiceIndex}](${choice.id})`;
      if (!ID.test(choice.id)) fail(cAt, `id выбора должен быть вида ${ID}`);
      if (choiceIds.has(choice.id)) fail(cAt, 'повторный id выбора в квесте');
      choiceIds.add(choice.id);
      if (!text(choice.label, LIMIT.choice)) fail(cAt, `label: нужен текст до ${LIMIT.choice} знаков`);
      if (!whole(choice.sparks, 0, 30)) fail(cAt, 'sparks: целое от 0 до 30');
      if (!targets.has(choice.next)) fail(cAt, `next указывает на неизвестное: ${choice.next}`);
      for (const key of Object.keys(choice.effects ?? {})) {
        if (!STATS.includes(key as typeof STATS[number])) fail(cAt, `неизвестный показатель: ${key}`);
        else if (!whole(choice.effects[key as typeof STATS[number]], -4, 4)) fail(cAt, `effects.${key}: целое от -4 до 4`);
      }
      for (const [key, value] of Object.entries(choice.requires ?? {})) {
        if (!['warmth', 'time', 'wit', 'secret'].includes(key)) fail(cAt, `неизвестное условие: ${key}`);
        else if (!whole(value, 0, 1000)) fail(cAt, `requires.${key}: целое от 0 до 1000`);
      }
      if (choice.secretStep !== undefined) {
        if (!whole(choice.secretStep, 1, 5)) fail(cAt, 'secretStep: целое от 1 до 5');
        else {
          steps.add(choice.secretStep);
          if (choice.secretStep > 1 && choice.requires?.secret !== choice.secretStep - 1) {
            fail(cAt, `шаг цепочки ${choice.secretStep} должен требовать requires.secret = ${choice.secretStep - 1}`);
          }
        }
      }
    });
  });

  const ranks = new Set<number>();
  quest.endings.forEach((ending, index) => {
    const eAt = `${at}.endings[${index}](${ending.id})`;
    if (!ENDING_ID.test(ending.id)) fail(eAt, `id концовки должен быть вида ${ENDING_ID}`);
    if (endingIds.has(ending.id)) fail(eAt, 'id концовки уже занят другим квестом');
    endingIds.add(ending.id);
    if (!text(ending.title, LIMIT.title)) fail(eAt, `title: нужен текст до ${LIMIT.title} знаков`);
    if (!text(ending.text, LIMIT.endingText)) fail(eAt, `text: нужен текст до ${LIMIT.endingText} знаков`);
    if (!text(ending.art, LIMIT.art)) fail(eAt, 'art: нужен ключ иллюстрации');
    if (!whole(ending.sparks, 0, 200)) fail(eAt, 'sparks: целое от 0 до 200');
    if (ranks.has(ending.rank)) fail(eAt, 'повторный rank');
    ranks.add(ending.rank);
  });

  if (!sceneIds.has(quest.start)) {
    fail(at, `start указывает на неизвестную сцену: ${quest.start}`);
    return false;
  }
  return true;
}

function validateRoutes(quest: Quest, at: string, fail: (path: string, message: string) => void): void {
  const sceneIds = new Set(quest.scenes.map(scene => scene.id));
  const reached = new Set<string>([quest.start]);
  const queue = [quest.start];
  while (queue.length) {
    const id = queue.shift()!;
    const scene = quest.scenes.find(item => item.id === id);
    for (const choice of scene?.choices ?? []) {
      if (sceneIds.has(choice.next) && !reached.has(choice.next)) {
        reached.add(choice.next);
        queue.push(choice.next);
      }
    }
  }
  for (const id of sceneIds) if (!reached.has(id)) fail(at, `сцена недостижима: ${id}`);

  const found = explore(quest);
  for (const id of found.deadEnds) fail(at, `тупик: в сцене ${id} нет доступных выборов`);
  for (const ending of quest.endings) if (!found.endings.has(ending.id)) fail(at, `концовка недостижима: ${ending.id}`);
  for (const id of found.secretWithoutChain) fail(at, `секретная концовка без цепочки: ${id}`);

  const maxStep = Math.max(0, ...quest.scenes.flatMap(scene => scene.choices.map(choice => choice.secretStep ?? 0)));
  for (const scene of quest.scenes) {
    for (const choice of scene.choices) {
      const ending = quest.endings.find(item => item.id === choice.next);
      if (ending?.secret && (maxStep < 1 || choice.requires?.secret !== maxStep)) {
        fail(at, `секретная концовка ${ending.id} должна требовать всю цепочку (requires.secret = ${maxStep})`);
      }
    }
  }
}

const CONDITIONS = [
  'clicker',
  'endings', 'secretEndings', 'allEndings', 'allSecrets', 'quests', 'allQuests', 'questEndings',
  'streak', 'gifts', 'referrals', 'earned', 'duelWins', 'winStreak', 'heroWin', 'heroWins', 'cupWin',
] as const;
const MOVES = ['warmth', 'time', 'wit', 'signature'] as const;
const BASIC_MOVES = ['warmth', 'time', 'wit'] as const;

function validateCondition(content: Content, when: unknown, at: string, fail: (path: string, message: string) => void): void {
  if (!when || typeof when !== 'object' || !CONDITIONS.includes((when as { type: string }).type as typeof CONDITIONS[number])) {
    fail(at, `when.type: одно из ${CONDITIONS.join(', ')}`);
    return;
  }
  const condition = when as { type: string; count?: unknown; days?: unknown; sparks?: unknown; quest?: unknown; hero?: unknown };
  if (content.arcadeOnly && ['endings', 'secretEndings', 'allEndings', 'allSecrets', 'quests', 'allQuests', 'questEndings'].includes(condition.type)) {
    fail(at, 'сюжетные условия отключены в аркадном режиме');
    return;
  }
  switch (condition.type) {
    case 'endings':
    case 'secretEndings':
    case 'quests':
    case 'referrals':
    case 'duelWins':
    case 'winStreak':
      if (!whole(condition.count, 1, 1000)) fail(at, 'when.count: целое от 1 до 1000');
      break;
    case 'heroWins': {
      const heroes = content.battles?.heroes?.length ?? 0;
      if (!whole(condition.count, 1, Math.max(1, heroes))) fail(at, `when.count: целое от 1 до ${heroes}`);
      break;
    }
    case 'streak':
    case 'gifts':
      if (!whole(condition.days, 1, 1000)) fail(at, 'when.days: целое от 1 до 1000');
      break;
    case 'earned':
      if (!whole(condition.sparks, 1, 1_000_000)) fail(at, 'when.sparks: целое от 1 до 1000000');
      break;
    case 'questEndings': {
      const quest = content.quests.find(item => item.id === condition.quest);
      if (!quest) fail(at, `when.quest: неизвестный квест ${condition.quest}`);
      else if (!whole(condition.count, 1, quest.endings.length)) fail(at, `when.count: целое от 1 до ${quest.endings.length}`);
      break;
    }
    case 'heroWin':
      if (!content.battles?.heroes?.some(hero => hero.id === condition.hero)) {
        fail(at, `when.hero: неизвестный герой ${condition.hero}`);
      }
      break;
    default:
      break;
  }
}

function validateRewards(content: Content, fail: (path: string, message: string) => void): void {
  if (!Array.isArray(content.rewards) || !content.rewards.length || content.rewards.length > 12) {
    fail('rewards', 'нужно от 1 до 12 наград');
    return;
  }
  const ids = new Set<string>();
  content.rewards.forEach((reward, index) => {
    const at = `rewards[${index}](${reward?.id})`;
    if (!reward || typeof reward !== 'object') {
      fail(at, 'награда должна быть объектом');
      return;
    }
    if (!ID.test(reward.id)) fail(at, `id награды должен быть вида ${ID}`);
    if (ids.has(reward.id)) fail(at, 'повторный id награды');
    if (!whole(reward.limit, 1, 1_000_000)) fail(at, 'limit: нужно положительное целое число');
    if (reward.benefit !== undefined && (!reward.benefit ||
      !['days', 'devices', 'points'].includes(reward.benefit.type) || !whole(reward.benefit.value, 1, 1_000_000)))
      fail(at, 'benefit: нужны дни, устройства или баллы и положительное целое количество');
    ids.add(reward.id);
    if (!text(reward.title, LIMIT.title)) fail(at, `title: нужен текст до ${LIMIT.title} знаков`);
    if (!text(reward.description, LIMIT.description)) fail(at, `description: нужен текст до ${LIMIT.description} знаков`);
    if (!text(reward.icon, LIMIT.icon)) fail(at, `icon: нужен символ до ${LIMIT.icon} знаков`);
    if (reward.when === undefined) {
      if (!whole(reward.price, 1, 1_000_000)) fail(at, 'price: целое от 1 до 1000000');
    } else {
      // Награда за достижение не покупается: цена нулевая, а условие обязано быть.
      if (reward.price !== 0) fail(at, 'price: награда с условием должна стоить 0');
      if (!text(reward.unlock, LIMIT.description)) fail(at, `unlock: нужен текст до ${LIMIT.description} знаков`);
      validateCondition(content, reward.when, at, fail);
    }
  });
  const big = content.rewards.filter(reward => reward?.benefit?.type === 'days' && reward.benefit.value >= 90);
  if (big.length > 1) fail('rewards', 'награда на 90 дней и больше может быть только одна');
}

function validateAchievements(content: Content, fail: (path: string, message: string) => void): void {
  if (!Array.isArray(content.achievements) || content.achievements.length > 40) {
    fail('achievements', 'нужно не больше 40 достижений');
    return;
  }
  const ids = new Set<string>();
  content.achievements.forEach((achievement, index) => {
    const at = `achievements[${index}](${achievement?.id})`;
    if (!achievement || typeof achievement !== 'object') {
      fail(at, 'достижение должно быть объектом');
      return;
    }
    if (!ID.test(achievement.id)) fail(at, `id достижения должен быть вида ${ID}`);
    if (ids.has(achievement.id)) fail(at, 'повторный id достижения');
    ids.add(achievement.id);
    if (!text(achievement.title, LIMIT.title)) fail(at, `title: нужен текст до ${LIMIT.title} знаков`);
    if (!text(achievement.description, LIMIT.description)) fail(at, `description: нужен текст до ${LIMIT.description} знаков`);
    if (!text(achievement.icon, LIMIT.icon)) fail(at, `icon: нужен символ до ${LIMIT.icon} знаков`);
    if (!whole(achievement.sparks, 0, 5000)) fail(at, 'sparks: целое от 0 до 5000');
    validateCondition(content, achievement.when, at, fail);
  });
}

function validateBattles(content: Content, fail: (path: string, message: string) => void): void {
  const battles = content.battles;
  if (!battles || typeof battles !== 'object' || !Array.isArray(battles.heroes) || !battles.heroes.length || battles.heroes.length > 12) {
    fail('battles', 'нужно от 1 до 12 героев');
    return;
  }
  const rules = battles.rules;
  if (!rules || typeof rules !== 'object') {
    fail('battles.rules', 'нужен объект правил');
  } else {
    for (const key of ['entry', 'win', 'cupEntry'] as const) {
      if (!whole(rules[key], 0, 100_000)) fail(`battles.rules.${key}`, 'целое от 0 до 100000');
    }
    if (!whole(rules.rounds, 1, 5)) fail('battles.rules.rounds', 'целое от 1 до 5');
    if (!whole(rules.winsNeeded, 1, rules.rounds)) fail('battles.rules.winsNeeded', 'целое от 1 до rounds');
    if (!whole(rules.dailyLimit, 1, 50)) fail('battles.rules.dailyLimit', 'целое от 1 до 50');
  }

  const ids = new Set<string>();
  battles.heroes.forEach((hero, index) => {
    const at = `battles.heroes[${index}](${hero?.id})`;
    if (!hero || typeof hero !== 'object') {
      fail(at, 'герой должен быть объектом');
      return;
    }
    if (!ID.test(hero.id)) fail(at, `id героя должен быть вида ${ID}`);
    if (ids.has(hero.id)) fail(at, 'повторный id героя');
    ids.add(hero.id);
    if (!text(hero.name, LIMIT.title)) fail(at, `name: нужен текст до ${LIMIT.title} знаков`);
    if (!text(hero.title, LIMIT.title)) fail(at, `title: нужен текст до ${LIMIT.title} знаков`);
    if (!text(hero.trophy, LIMIT.title)) fail(at, `trophy: нужен текст до ${LIMIT.title} знаков`);
    if (!text(hero.trophyIcon, LIMIT.icon)) fail(at, `trophyIcon: нужен символ до ${LIMIT.icon} знаков`);
    if (!text(hero.art, LIMIT.art)) fail(at, 'art: нужен ключ иллюстрации');
    if (!BASIC_MOVES.includes(hero.style)) fail(at, `style: одно из ${BASIC_MOVES.join(', ')}`);
    for (const move of BASIC_MOVES) {
      if (!text(hero.moves?.[move], LIMIT.choice)) fail(at, `moves.${move}: нужен текст до ${LIMIT.choice} знаков`);
    }
    if (!text(hero.signature?.name, LIMIT.choice)) fail(at, `signature.name: нужен текст до ${LIMIT.choice} знаков`);
    if (!text(hero.signature?.text, LIMIT.endingText)) fail(at, `signature.text: нужен текст до ${LIMIT.endingText} знаков`);
    if (!Array.isArray(hero.pattern) || !hero.pattern.length || hero.pattern.length > 9) {
      fail(at, 'pattern: от 1 до 9 ходов');
    } else {
      for (const move of hero.pattern) {
        if (!MOVES.includes(move)) fail(at, `pattern: неизвестный ход ${String(move)}`);
      }
    }
    for (const key of ['intro', 'win', 'lose', 'tie'] as const) {
      if (!text(hero[key], LIMIT.endingText)) fail(at, `${key}: нужен текст до ${LIMIT.endingText} знаков`);
    }
  });

  if (!Array.isArray(battles.cup) || battles.cup.length < 2 || battles.cup.length > 5) {
    fail('battles.cup', 'в кубке от 2 до 5 этапов');
  } else {
    battles.cup.forEach((id, index) => {
      if (!ids.has(id)) fail(`battles.cup[${index}]`, `неизвестный герой ${String(id)}`);
    });
    if (new Set(battles.cup).size !== battles.cup.length) fail('battles.cup', 'повторный герой в кубке');
  }
}

/** Возвращает список проблем; пустой массив — контент валиден. */
export function validateContent(content: Content): string[] {
  const problems: string[] = [];
  const fail = (path: string, message: string) => problems.push(`${path}: ${message}`);

  if (!whole(content.version, 1, 1000)) fail('version', 'нужно целое число от 1');
  if (!text(content.title, LIMIT.title)) fail('title', `нужен текст до ${LIMIT.title} знаков`);
  if (!Array.isArray(content.quests) || (!content.arcadeOnly && !content.quests.length) || content.quests.length > 40) {
    fail('quests', 'нужно от 1 до 40 квестов');
    return problems;
  }

  if (content.arcadeOnly && content.quests.length) fail('quests', 'в аркадном режиме список должен быть пустым');

  const questIds = new Set<string>();
  const endingIds = new Set<string>();
  const ready: Quest[] = [];
  content.quests.forEach((quest, index) => {
    const at = `quests[${index}](${quest?.id})`;
    if (!quest || typeof quest !== 'object') {
      fail(at, 'квест должен быть объектом');
      return;
    }
    if (questIds.has(quest.id)) fail(at, 'повторный id квеста');
    questIds.add(quest.id);
    if (validateQuest(quest, at, endingIds, fail)) ready.push(quest);
  });

  if (!Array.isArray(content.daily) || !content.daily.length || content.daily.some((gift, index) => gift?.day !== index + 1)) {
    fail('daily', 'дни подарков должны идти подряд с 1');
  } else {
    content.daily.forEach((gift, index) => {
      if (!whole(gift.sparks, 0, 1000)) fail(`daily[${index}]`, 'sparks: целое от 0 до 1000');
      if (gift.hint !== undefined && !text(gift.hint, LIMIT.hint)) fail(`daily[${index}]`, `hint: текст до ${LIMIT.hint} знаков`);
    });
  }

  for (const key of ['newEnding', 'repeatEnding', 'questComplete', 'streakBonus', 'referral', 'invited'] as const) {
    if (!whole(content.sparks?.[key], 0, 1000)) fail(`sparks.${key}`, 'целое от 0 до 1000');
  }
  if (!whole(content.sparks?.maxStreakBonusSteps, 0, 30)) fail('sparks.maxStreakBonusSteps', 'целое от 0 до 30');

  validateBattles(content, fail);
  validateRewards(content, fail);
  validateAchievements(content, fail);

  // Маршруты проверяются у каждого структурно целого квеста, независимо от остальных замечаний.
  ready.forEach(quest => validateRoutes(quest, `quests(${quest.id})`, fail));
  return problems;
}
