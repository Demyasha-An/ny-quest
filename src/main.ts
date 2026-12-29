import './app.css';
import './ui/styles.css';
import { createApiClient } from './adapter/http.ts';
import { createDevAdapter } from './adapter/dev.ts';
import { createServerDevAdapter } from './adapter/server-dev.ts';
import { createTelegramAdapter, readInitData } from './adapter/telegram.ts';
import type { Content } from './core/types.ts';
import { resolveMode } from './mode.ts';
import { mount } from './ui/index.ts';
import raw from '../content/content.json' with { type: 'json' };
import tower from '../content/quests/tower.json' with { type: 'json' };

const root = document.getElementById('app');
if (!root) throw new Error('Не найден контейнер #app');

// Локальный режим без сервера получает только первый квест; полный набор — через сервер.
const devContent = { ...raw, quests: [tower] } as unknown as Content;

const params = new URLSearchParams(location.search);
const start = params.get('start');
const mode = resolveMode(params, readInitData(window), __DEV__);

// __DEV__ — признак отладочной сборки: в боевой эти ветки вырезаются вместе с адаптерами.
if (__DEV__ && mode === 'dev-local') {
  // Отладочная сборка: состояние в памяти, награды — заглушки.
  // ?start=YYYY-MM-DD показывает игру до даты старта, ?super=1 — интерфейс тестового аккаунта.
  mount(root, createDevAdapter({
    content: devContent,
    ...(start ? { startDate: start } : {}),
    ...(params.get('super') ? { superuser: true } : {}),
  }));
} else if (__DEV__ && mode === 'dev-server') {
  // Отладочная сборка: настоящий сервер, нужен DEV_MODE=1 на сервере.
  mount(root, createServerDevAdapter(createApiClient(), params.get('devId') ?? 'local'));
} else if (mode === 'telegram') {
  // Адрес API не переопределяется из адреса страницы: initData уходит только своему серверу.
  mount(root, createTelegramAdapter(createApiClient(), window));
} else {
  root.textContent = '';
  const box = document.createElement('div');
  box.className = 'ny-gate';
  const title = document.createElement('h1');
  title.textContent = 'Спаси Новый год';
  const text = document.createElement('p');
  text.textContent = 'Игра открывается в Telegram. Запустите её по кнопке бота.';
  box.append(title, text);
  root.append(box);
}
