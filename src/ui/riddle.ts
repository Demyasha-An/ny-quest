// Один и тот же вопрос для всех игроков в течение московских суток.
const riddles = [
  ['На ёлке 12 шаров. Каждый третий — синий, остальные — серебряные. Сколько серебряных?',
    ['4', '8', '9'], 1, 'Синих четыре: 3, 6, 9 и 12. Осталось восемь серебряных.'],
  ['Часы пробили четыре раза за 6 секунд. Сколько секунд займут 12 ударов с тем же интервалом?',
    ['18', '24', '22'], 2, 'Между четырьмя ударами три паузы по 2 секунды. Между двенадцатью — одиннадцать.'],
  ['В полночь пошёл снег. Может ли через 72 часа в Москве светить солнце?',
    ['Нет', 'Да', 'Зависит от облаков'], 0, 'Пройдёт ровно трое суток. В Москве снова будет полночь.'],
  ['Две одинаковые машины упакуют две коробки за две минуты. За сколько минут пять таких машин упакуют пять коробок?',
    ['5', '2', '10'], 1, 'Каждой машине достанется одна коробка. Все работают одновременно.'],
  ['В тёмном сундуке красные и синие варежки. Сколько нужно достать, чтобы точно нашлись две одного цвета?',
    ['2', '4', '3'], 2, 'Если первые две разные, третья совпадёт по цвету с одной из них.'],
  ['Упряжка обогнала сани, шедшие вторыми. На каком месте теперь упряжка?',
    ['На первом', 'На втором', 'На третьем'], 1, 'Упряжка заняла место тех, кого обогнала. Лидер всё ещё впереди.'],
  ['В коробке 8 конфет. Ты взял все, кроме трёх. Сколько конфет ты взял?',
    ['5', '3', '8'], 0, 'В коробке осталось три конфеты. Восемь минус три — пять.'],
  ['На катке четверо друзей. Каждый поздоровался за руку с каждым ровно один раз. Сколько было рукопожатий?',
    ['12', '4', '6'], 2, 'Первый пожал три руки, второй — ещё две, третий — одну.'],
  ['Между пятью фонарями вдоль прямой аллеи одинаковые промежутки по 3 метра. Сколько метров от первого до последнего?',
    ['15', '12', '9'], 1, 'Между пятью фонарями четыре промежутка по три метра.'],
  ['Каждую ночь площадь льда на озере удваивается. На десятое утро озеро замёрзло целиком. Когда лёд занимал половину?',
    ['На девятое утро', 'На пятое утро', 'На восьмое утро'], 0, 'До полного покрытия оставалось одно удвоение.'],
] as const;

export function riddleFor(today: string) {
  const day = Math.floor(Date.parse(today) / 86400000);
  return riddles[day % riddles.length]!;
}

const answers = new Map<string, number>();
export function mountRiddle(body: HTMLElement, today: string, playerId: string) {
  const [question, choices, correct, explanation] = riddleFor(today);
  const key = `d3mvpn:riddle:${playerId}:${today}`;
  let answer = answers.get(key);
  try {
    const saved = localStorage.getItem(key);
    if (answer === undefined && saved && /^[012]$/.test(saved)) answer = Number(saved);
  } catch { /* В приватном режиме сохраняем выбор на время сеанса. */ }
  const card = document.createElement('section');
  card.className = 'card riddle';
  const title = document.createElement('h2');
  title.textContent = 'Загадка дня';
  const text = document.createElement('p');
  text.textContent = question;
  const result = document.createElement('p');
  result.setAttribute('role', 'status');
  const note = document.createElement('small');
  note.textContent = 'Одна попытка · Обновление в 00:00 МСК';
  const buttons = choices.map((label, index) => {
    const button = document.createElement('button');
    button.className = 'secondary wide';
    button.textContent = label;
    button.onclick = () => {
      if (answer !== undefined) return;
      answer = index;
      answers.set(key, index);
      try { localStorage.setItem(key, String(index)); } catch { /* Хранилище недоступно. */ }
      reveal(index);
    };
    return button;
  });
  function reveal(index: number) {
    buttons.forEach((button, i) => {
      button.disabled = true;
      if (i === correct) button.textContent = `✓ ${choices[i]}`;
      else if (i === index) button.textContent = `✗ ${choices[i]}`;
    });
    result.textContent = `${index === correct ? 'Верно!' : `Ответ: ${choices[correct]}.`} ${explanation}`;
    note.textContent = 'Следующая загадка — завтра в 00:00 МСК';
  }
  card.append(title, text, ...buttons, result, note);
  if (answer !== undefined) reveal(answer);
  body.append(card);
}
