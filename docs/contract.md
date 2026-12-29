# Контракт ny-quest

Единственный источник правды по формам данных и границам слоёв. Код читает `src/core/types.ts` и `src/adapter/types.ts`; здесь описаны правила, которые типами не выразить.

## 1. Что это

Новогодняя мини-игра «Спаси Новый год»: Telegram Mini App + свой бэкенд + свой бот. Отдельный продукт, не плагин Rezeis. Позже переносится в кабинет: меняется только `adapter`.

MVP: квест из 5 сцен с 5 концовками, искры, ежедневный подарок, два промокода (обычный и секретный), реферальная ссылка, напоминания бота, админ-страница. Таблица лидеров, магазин искр, звук, вторая волна, иллюстрации — после запуска.

## 2. Слои и владение файлами

| Слой | Пути | Кто пишет |
|---|---|---|
| Контракт | `docs/contract.md`, `src/core/types.ts`, `src/adapter/types.ts` | оркестратор |
| Правила игры | `src/core/**` (кроме `types.ts`), `content/**`, `tests/core/**` | lane A |
| Интерфейс | `src/ui/**` | lane B |
| Сервер, бот, деплой | `server/**`, `bot/**`, `deploy/**`, `tests/server/**`, `tests/bot/**` | lane C |
| Оболочка | `package.json`, `tsconfig.json`, `build.mjs`, `public/**`, `src/main.ts`, `src/adapter/**` (кроме `types.ts`), `tests/adapter/**` | lane D |

Никто не меняет чужие пути. Если контракта не хватает — не расширять молча, а написать в ответе.

Тексты интерфейса, включая названия и подсказки карточек наград, лежат в `src/ui/strings.ts`. В `content` — сюжет и подарки дней.

## 3. Правила кода

- Node 26. Локально: `. .\activate.ps1` в папке проекта (Node лежит в `D:\RR-Plugins\.tools`).
- TypeScript со снятием типов: только `import type` для типов, относительные импорты с расширением `.ts`, никаких `enum`, `namespace`, декораторов и параметров-свойств.
- Зависимостей во время выполнения нет: `node:http`, `node:sqlite`, `node:crypto`, `fetch`. Dev-зависимости — `typescript`, `esbuild`, `@types/node`; новые не добавлять без согласования.
- Секретов в коде и репозитории нет. Токены — только из окружения.
- `npm test` — `node --test "tests/**/*.test.ts"`; `npm run typecheck` — `tsc --noEmit`; `npm run build` — `node build.mjs` (собирает `dist/game.js`, `dist/game.css`, `dist/index.html`, `dist/server.js`). Боевая сборка — `npm run build`; отладочная — `npm run build:dev`, только в ней доступны локальные режимы `?dev=1` и `?dev=server`.

## 4. Правила игры (core)

`core` — чистые функции без DOM, сети и файловой системы. Состояние иммутабельно: каждое событие возвращает новый объект.

API (`src/core/index.ts`):

```ts
createInitialState(content: Content): GameState
currentScene(content: Content, state: GameState): Scene | null
availableChoices(content: Content, state: GameState): Choice[]
applyEvent(content: Content, state: GameState, event: GameEvent): ApplyResult
rewardEligibility(content: Content, state: GameState): RewardEligibility
validateContent(content: Content): string[]   // список проблем; пустой массив = контент валиден
```

Правила событий:

- `start` — всегда разрешён. Начинает новый забег: `sceneId = content.start`, показатели и `secret` обнуляются. Найденные концовки, искры, подарки и рефералы сохраняются.
- `choose` — только при `sceneId !== null` и если `choiceId` есть среди `availableChoices`. Применяет `effects`, начисляет `choice.sparks`. Если `secretStep` больше текущего `secret`, поднимает его до `secretStep`. Если `next` — концовка: начисляет `ending.sparks`, при первой находке добавляет её в `endings` и начисляет `content.newEndingSparks`, увеличивает `runs`, запоминает `lastEndingId`, ставит `sceneId = null`, `finished = true`. Иначе переводит на сцену `next`.
- `claimDaily` — `date` в формате `YYYY-MM-DD`, `day` в пределах `content.daily`. Ошибка, если `date` равен `daily.lastDate` или меньше него. Серия: если `lastDate` — предыдущий календарный день, `streak + 1`, иначе `1`. Начисляет `gift.sparks` плюс бонус серии `min(streak - 1, maxStreakBonusSteps) * streakBonusSparks`. `days += 1`.
- `referral` — начисляется сервером пригласившему: `referrals += 1`, `sparks += content.referralSparks`.
- `availableChoices` отсекает выборы, у которых `requires` не выполнен: каждое заданное поле — это минимальный порог.
- Ошибки `applyEvent` — короткие коды: `not_in_scene`, `unknown_choice`, `choice_locked`, `bad_date`, `bad_day`, `already_claimed`, `unknown_event`.

Требования к контенту (проверяет `validateContent` и тесты):

- id сцен, выборов и концовок уникальны; `start` существует; каждый `next` указывает на сцену или концовку; в каждой сцене есть хотя бы один выбор.
- В последней сцене у каждого игрока доступен хотя бы один выбор (тупиков нет).
- Каждая концовка достижима; секретная — только через секретную цепочку.
- Дни подарков идут подряд с 1.

## 5. Квест

Сцены: `market` (Ёлочный базар) → `home` (Дом) → `crossing` (Ледяная переправа) → `tower` (Часовая башня) → `midnight` (Полночь). В первых четырёх по 3 выбора, каждый двигает тепло (`warmth`), время (`time`) или смекалку (`wit`).

Концовки: `perfect` «Идеальный праздник», `warm` «Тёплый вечер», `rush` «Снежный драйв», `surprise` «Сюрприз под ёлкой», `secret` «Полуночный экспресс».

- `surprise` — без требований, доступна всегда (запасной вариант).
- `warm` требует `warmth`, `rush` требует `time`.
- `perfect` требует баланса всех трёх показателей.
- `secret` требует `secret >= 3`; цепочка собирается тремя особыми выборами в сценах `market`, `home`, `tower` (`secretStep` 1, 2, 3). Подсказки к ним приходят в подарках дней 2, 4 и 6.

Тон текстов: тёплый, новогодний, без рекламы и обещаний наград от имени сервиса. Длина текста сцены — до 350 знаков, выбора — до 60.

## 6. Adapter

Интерфейс — `src/adapter/types.ts`. Реализации: `telegram` (боевой) и `dev` (локальная проверка). Локальные режимы компилируются только в отладочную сборку.

- Ссылку-приглашение (`config.inviteUrl`) собирает сервер. UI не формирует адреса Telegram и не переопределяет адрес API.
- Повторный `bootstrap()` при открытой сессии идёт по токену (`GET /api/bootstrap`). `initData` перепроверяется только при открытии сессии: он живёт 24 часа, токен — 30 суток.

- `bootstrap()` — отдаёт контент, состояние, статусы наград, уже полученные промокоды (`codes`) и конфиг. В конфиге есть `startDate`: пока дата сервера раньше него, интерфейс показывает экран «Скоро начнём», а события отклоняются.
- `send(event)` — отправляет событие на сервер и возвращает новое состояние, результат и статусы наград.
- `claim(kind)` — забирает промокод.
- `share(text, url)` — шаринг в Telegram.
- `openUrl(url)` — открытие ссылки (в Telegram — через `WebApp.openLink`).

UI не знает, откуда пришли данные, и не ходит в сеть сам.

## 7. HTTP API

Авторизация: `Authorization: Bearer <token>`; токен — HMAC-SHA256 от id игрока и срока, подпись `SESSION_SECRET`. Срок действия токена — 30 суток.

| Метод | Тело | Ответ | Ошибки |
|---|---|---|---|
| `POST /api/session` | `{ initData, ref? }` | `200 { token, bootstrap }` | `401` неверный `initData`; `403` dev-режим выключен |
| `GET /api/bootstrap` | — | `200 Bootstrap` | `401` |
| `POST /api/event` | `{ event: GameEvent }` | `200 EventResponse` | `400 { error }`; `429` |
| `POST /api/reward/claim` | `{ kind }` | `200 { code }` | `409 { error: 'not_eligible' \| 'already_claimed' \| 'pool_empty' }`; `429` |
| `POST /api/reset` | `{}` | `200 Bootstrap` | `403` — аккаунт не тестовый; `401`; `429` |
| `GET /api/health` | — | `200 { ok: true }` | — |
| `GET /admin?token=` | — | HTML со статистикой | `403` |
| `POST /admin/codes?token=&kind=` | `text/plain`, коды по одному на строку | `200 { added }` | `403`; `400` |
| `GET /admin/export.csv?token=` | — | CSV | `403` |
| `GET /`, `/game.js`, `/game.css` | — | статика из `dist/` | `404` |

Правила сервера:

- `initData` проверяется по алгоритму Telegram Web App: `secret_key = HMAC_SHA256(BOT_TOKEN, "WebAppData")`, `hash = HMAC_SHA256(secret_key, data_check_string)`, `auth_date` не старше 24 часов. Игрок — `user.id` из `initData`.
- В `bootstrap` сервер отдаёт `codes` — промокоды, которые этот игрок уже получил по каждому виду. Чужие коды не отдаются.
- Сервер сам применяет `applyEvent` к состоянию из базы и сам считает дату МСК и день кампании. Клиенту не доверять ни в чём.
- Состояние и награды пишутся в SQLite (`node:sqlite`) в одной транзакции.
- Rate limit: не больше 30 событий в минуту и 10 попыток награды в минуту на игрока.
- Пока `campaignActive === false`, события игры и выдача наград отклоняются с кодом `campaign_over`.
- Dev-режим: `DEV_MODE=1` разрешает `POST /api/session` с `{ dev: true, devId }`; в бою переменная равна `0`.
- Тестовый аккаунт (Telegram ID из `SUPERUSER_IDS`) играет и при неактивной кампании. Его награды — тестовые коды `TEST-BASIC` и `TEST-SECRET` из отдельной таблицы; настоящий пул не затрагивается. `POST /api/reset` сбрасывает его прогресс и тестовые награды. В статистике, выгрузке и напоминаниях такие аккаунты не участвуют.

## 8. Награды

- `basic` доступен, когда найдена хотя бы одна концовка; `secret` — когда найдены все.
- Пул кодов загружается через админку. Каждый код выдаётся один раз и одному игроку.
- Игрок получает не больше одного кода каждого вида. Если пул пуст — `pool_empty`. Тестовый аккаунт получает тестовые коды и пул не расходует.

## 9. Бот

- `/start` и `/start ref_<код>` — запоминает чат и реферал, присылает кнопку запуска игры. Канонический вид ссылки — `https://t.me/<бот>?start=ref_<код>`; код без префикса бот тоже принимает.
- `/stop` и кнопка «Отключить напоминания» под сообщениями бота — отключают напоминания.
- Напоминание — не чаще одного раза в сутки в `REMINDER_HOUR_MSK`, только тем, кто запускал бота, не отключил напоминания и ещё не нашёл ни одной концовки. Тестовые аккаунты напоминаний не получают.

## 10. Конфигурация

Переменные окружения — `.env.example`. Обязательные в бою: `BOT_TOKEN`, `SESSION_SECRET`, `ADMIN_TOKEN`, `PUBLIC_URL`, `CABINET_URL`. Необязательная: `SUPERUSER_IDS` — Telegram ID тестовых аккаунтов через запятую. Остальные имеют значения по умолчанию.
