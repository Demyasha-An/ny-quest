# Контракт ny-quest

Единственный источник правды по формам данных и границам слоёв. Код читает `src/core/types.ts` и `src/adapter/types.ts`; здесь описаны правила, которые типами не выразить. Правила написания квестов — `docs/content.md`.

## 1. Что это

Новогодняя мини-игра «Спаси Новый год»: Telegram Mini App + бэкенд + бот. Набор из 20 квестов, 127 сцен и 100 концовок. Отдельный продукт, не плагин Rezeis. Позже переносится в кабинет: меняется только `adapter`.

## 2. Слои и владение файлами

| Слой | Пути |
|---|---|
| Контракт | `docs/contract.md`, `docs/content.md`, `src/core/types.ts`, `src/adapter/types.ts` |
| Правила игры | `src/core/**` (кроме `types.ts`), `tests/core/**` |
| Контент | `content/content.json`, `content/quests/**`, `scripts/check-quest.mjs` |
| Интерфейс | `src/ui/**` |
| Сервер, бот, деплой | `server/**`, `bot/**`, `deploy/**`, `tests/server/**`, `tests/bot/**` |
| Оболочка | `package.json`, `tsconfig.json`, `build.mjs`, `public/**`, `src/main.ts`, `src/adapter/**` (кроме `types.ts`), `tests/adapter/**`, `tests/ui/**` |

Никто не меняет чужие пути. Если контракта не хватает — не расширять молча, а написать в ответе.

Тексты интерфейса, включая названия и подсказки карточек наград, лежат в `src/ui/strings.ts`. В `content` — квесты и подарки дней.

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
migrateState(content: Content, raw: unknown): GameState
getQuest(content: Content, id: string | null): Quest | null
currentScene(content: Content, state: GameState): Scene | null
availableChoices(content: Content, state: GameState): Choice[]
questStatuses(content: Content, state: GameState): QuestStatus[]
applyEvent(content: Content, state: GameState, event: GameEvent): ApplyResult
affordable(content: Content, state: GameState): string[]          // id наград, которые открыты и по карману
purchase(content: Content, state: GameState, rewardId: string): PurchaseResult
holds(content: Content, state: GameState, when: Condition): boolean
unlocked(choice: Choice, stats: Stats, secret: number): boolean
getHero(content: Content, id: string | null): Hero | null
judge(mine: Move, theirs: Move): 'win' | 'lose' | 'tie'
foeMove(hero: Hero, duel: DuelState): Move
availableMoves(duel: DuelState): Move[]
validateContent(content: Content): string[]   // список проблем; пустой массив = контент валиден
```

Правила событий:

- `start` с `questId` — квест должен существовать (`unknown_quest`) и быть открытым (`quest_locked`). Квест открыт, если он первый в списке или в предыдущем найдена хотя бы одна концовка. Событие начинает забег: `questId`, `sceneId = quest.start`, показатели и секрет этого квеста обнуляются. Найденные концовки, искры, подарки и рефералы сохраняются.
- `choose` — только при открытой сцене и если `choiceId` есть среди `availableChoices`. Применяет `effects`. Искры за выбор начисляются один раз за квест: выбор оплачивается, только если квест ещё не пройден до конца и этот выбор не оплачивался раньше (`quests[id].paid` хранит оплаченные выборы). Перезапуск квеста до концовки не даёт заработать повторно. Если `secretStep` больше текущего секрета квеста, поднимает его. Если `next` — концовка: первая находка приносит `ending.sparks + sparks.newEnding`, повторная — `sparks.repeatEnding`; счётчик забегов квеста растёт. Когда найдены все концовки квеста, событие сообщает `questCompleted` и начисляет `sparks.questComplete`. Если этим событием открылся следующий квест, `unlockedQuest` содержит его id.
- `claimDaily` — `date` в формате `YYYY-MM-DD`, `day` в пределах `content.daily`. Ошибка, если `date` равен `daily.lastDate` или меньше него. Серия: если `lastDate` — предыдущий календарный день, `streak + 1`, иначе `1`. Начисляет `gift.sparks` плюс бонус серии `min(streak - 1, maxStreakBonusSteps) * streakBonus`.
- `referral` — начисляется сервером пригласившему: `referrals += 1`, `sparks += sparks.referral`. Приглашение, полученное до старта кампании, не теряется: оно хранится в `chats.pending` и начисляется при следующем входе игрока после старта. Уже зарегистрированного игрока засчитывает только приглашение из бота, параметр `ref` от клиента — нет. Один игрок засчитывается ровно одному пригласившему.
- `availableChoices` отсекает выборы, у которых `requires` не выполнен: каждое заданное поле — минимальный порог.
- `duel` с `heroId`, `mode` и `date` — начинает поединок: списывает вход (`rules.entry` или `rules.cupEntry` в режиме `cup`) и кладёт `battle.duel`. Ошибки: `battle_busy` (уже идёт поединок), `unknown_hero`, `bad_date` (неверная дата или дата назад), `daily_limit` (лимит поединков в сутки), `not_enough_sparks`, `hero_locked` (кубок открыт только после победы над всеми героями и начинается с первого этапа).
- `round` с `move` — ход в текущем поединке. Ходы: `warmth`, `time`, `wit` и `signature`. Тепло одолевает смекалку, смекалка — время, время — тепло; одинаковые ходы — ничья; `signature` бьёт любой обычный ход, приём против приёма — ничья. Соперник ходит по своему почерку (`hero.pattern` по кругу), приём срабатывает только при заряде 2. Заряд обеих сторон растёт на 1 за раунд. Проигравший раунд теряет сердце. Поединок кончается, когда у кого-то не осталось сердец или сыграно `rules.maxRounds`; тогда побеждает тот, у кого сердец больше, при равенстве — ничья. Ошибки: `no_duel`, `bad_move`, `unknown_hero`.
- Победа приносит `rules.win`, продлевает серию и добавляет героя в `battle.heroes`; поражение обнуляет серию; ничья не трогает серию и возвращает вход. В режиме `cup` победа на этапе сразу ставит следующий этап (`result.battle.nextStage`), победа на последнем этапе выигрывает кубок (`battle.cup`, `result.battle.cup`); поражение или ничья закрывают попытку.
- Ошибки `applyEvent` — короткие коды: `not_in_scene`, `unknown_choice`, `choice_locked`, `unknown_quest`, `quest_locked`, `bad_date`, `bad_day`, `already_claimed`, `unknown_event`, `battle_busy`, `unknown_hero`, `hero_locked`, `daily_limit`, `no_duel`, `bad_move`.
- `migrateState` переносит сохранённое состояние первой версии (один квест, поля в корне) в текущее и отбрасывает то, чего больше нет в контенте. У старых состояний нет `earned` и `achievements`: `earned` считается равным балансу. Прогресс битв и незаконченный поединок переносятся; поединок с неизвестным героем и испорченный лог раундов — нет.

Достижения:

- После каждого события `applyEvent` выдаёт достижения, условия которых (`when`) выполнены и которых ещё нет в `state.achievements`. Список выданных приходит в `result.achievements`, их бонусы прибавляются к `result.sparksGained`, `sparks` и `earned`.
- Условия: `endings`/`secretEndings` — сколько найдено концовок (всех или секретных); `allEndings`/`allSecrets` — все концовки или все секретные концовки набора; `quests` — сколько квестов пройдено полностью; `allQuests`; `questEndings` — сколько концовок конкретного квеста; `streak` — серия дней; `gifts` — сколько подарков дней получено; `referrals` — приглашённые друзья; `earned` — суммарно заработано искр; `duelWins` — побед в поединках; `winStreak` — лучшая серия побед подряд; `heroWin` — победа над конкретным героем; `heroWins` — сколько героев побеждено; `cupWin` — кубок выигран.
- Покупка награды — `purchase`: списывает `reward.price` с `sparks`, `earned` не уменьшается. Награда с условием (`reward.when`) не покупается, пока условие не выполнено, и стоит 0. Ошибки: `unknown_reward`, `not_enough_sparks`, `reward_locked`. Промокод выдаёт сервер, ядро про коды ничего не знает.

## 5. Квесты

Формат квеста, правила текстов и проверка — `docs/content.md`. Список квестов и порядок открытия — `content/content.json`, файлы квестов — `content/quests/<id>.json`. В манифесте же лежат подарки дней (`daily`), правила искр (`sparks`), магазин (`rewards`) и достижения (`achievements`). Герои и правила поединков — `content/battles.json`. Сервер читает набор при старте и не поднимается, если `validateContent` нашёл проблемы.

Иллюстрации сцен, концовок и обложек — по ключам из библиотеки `src/ui/art*.ts`. Неизвестный ключ — без иллюстрации.

## 6. Adapter

Интерфейс — `src/adapter/types.ts`. Реализации: `telegram` (боевой) и `dev` (локальная проверка). Локальные режимы компилируются только в отладочную сборку.

- Ссылку-приглашение (`config.inviteUrl`) собирает сервер. UI не формирует адреса Telegram и не переопределяет адрес API.
- Повторный `bootstrap()` при открытой сессии идёт по токену (`GET /api/bootstrap`). `initData` перепроверяется только при открытии сессии: он живёт 24 часа, токен — 30 суток.
- `bootstrap()` — отдаёт контент, состояние, статусы наград по их id (`rewards`), уже полученные промокоды по id награды (`codes`) и конфиг. В конфиге есть `startDate`: пока дата сервера раньше него, интерфейс показывает экран «Скоро начнём», а события отклоняются.
- `send(event)` — отправляет событие на сервер и возвращает новое состояние, результат и статусы наград.
- `claim(rewardId)` — покупает награду: возвращает промокод, состояние после списания цены и статусы наград.
- `reset()` — сброс прогресса тестового аккаунта.
- `share(text, url)` — шаринг в Telegram. `openUrl(url)` — открытие ссылки.

UI не знает, откуда пришли данные, и не ходит в сеть сам.

## 7. HTTP API

Авторизация: `Authorization: Bearer <token>`; токен — HMAC-SHA256 от id игрока и срока, подпись `SESSION_SECRET`. Срок действия токена — 30 суток.

| Метод | Тело | Ответ | Ошибки |
|---|---|---|---|
| `POST /api/session` | `{ initData, ref? }` | `200 { token, bootstrap }` | `401` неверный `initData`; `403` dev-режим выключен |
| `GET /api/bootstrap` | — | `200 Bootstrap` | `401` |
| `POST /api/event` | `{ event: GameEvent }` | `200 EventResponse` | `400 { error }`; `429` |
| `POST /api/reward/claim` | `{ reward }` — id награды | `200 { code, state, rewards }` | `400 { error: 'bad_reward' }`; `409 { error: 'not_enough_sparks' \| 'already_claimed' \| 'pool_empty' }`; `429` |
| `POST /api/reset` | `{}` | `200 Bootstrap` | `403` — аккаунт не тестовый; `401`; `429` |
| `GET /api/health` | — | `200 { ok: true }` | — |
| `GET /admin?token=` | — | HTML со статистикой | `403` |
| `POST /admin/codes?token=&kind=` | `text/plain`, коды по одному на строку | `200 { added }` | `403`; `400` |
| `GET /admin/export.csv?token=` | — | CSV | `403` |
| `GET /`, `/game.js`, `/game.css` | — | статика из `dist/` | `404` |

Правила сервера:

- `initData` проверяется по алгоритму Telegram Web App: `secret_key = HMAC_SHA256("WebAppData", BOT_TOKEN)`, `hash = HMAC_SHA256(secret_key, data_check_string)`, `auth_date` не старше 24 часов. Игрок — `user.id` из `initData`.
- В `bootstrap` сервер отдаёт `codes` — промокоды, которые этот игрок уже получил, по id награды. Чужие коды не отдаются.
- Сервер сам применяет `applyEvent` к состоянию из базы, сам считает дату МСК и день кампании и сам подставляет `questId` по умолчанию для старого клиента (первый квест). Дату поединка сервер тоже подставляет сам: клиент не может продлить суточный лимит. Клиенту не доверять ни в чём.
- При загрузке состояние проходит `migrateState`.
- Состояние и награды пишутся в SQLite (`node:sqlite`) в одной транзакции.
- Rate limit: не больше 30 событий в минуту и 10 попыток награды в минуту на игрока.
- Пока `campaignActive === false`, события игры и выдача наград отклоняются с кодом `campaign_over`.
- Dev-режим: `DEV_MODE=1` разрешает `POST /api/session` с `{ dev: true, devId }`; в бою переменная равна `0`.
- Тестовый аккаунт (Telegram ID из `SUPERUSER_IDS`) играет и при неактивной кампании. Его награды — тестовые коды `TEST-<ID>` из отдельной таблицы; настоящий пул не затрагивается. `POST /api/reset` сбрасывает его прогресс и тестовые награды. В статистике, выгрузке и напоминаниях такие аккаунты не участвуют.
- Таблицы `codes` и `gifts` хранят `kind` — id награды из `content.rewards`. База первой версии (с ограничением на два вида) переносится на новую схему при старте в одной транзакции: коды и выдачи сохраняются, после переноса проверяется целостность внешних ключей.
- Статистика админки и CSV не учитывают тестовые аккаунты, включая счётчик приглашений. Остатки пулов считаются по `kind`: всего кодов в пуле и выдано из него.

## 8. Награды

- Магазин — `content.rewards`: список наград с ценой в искрах. Награда доступна, когда на счету не меньше её цены.
- Награда с условием (`when`) не покупается за искры: она открывается достижением, стоит 0 и забирается в магазине как обычная. Пока условие не выполнено — `reward_locked`.
- Покупка списывает цену с баланса. Каждую награду игрок покупает не больше одного раза.
- У каждой награды свой пул промокодов, он загружается через админку (`POST /admin/codes?kind=<id>`). Каждый код выдаётся один раз и одному игроку.
- Статусы награды в `rewards`: `locked` — не хватает искр; `available` — можно купить; `claimed` — код получен; `empty` — искр хватает, но в пуле не осталось кодов. Покупка при пустом пуле — `pool_empty`.
- Тестовый аккаунт получает тестовые коды и пул не расходует.

## 9. Бот

- `/start` и `/start ref_<код>` — запоминает чат и реферал, присылает кнопку запуска игры. Канонический вид ссылки — `https://t.me/<бот>?start=ref_<код>`; код без префикса бот тоже принимает. Любой другой параметр `?start=...` (например, метка из рассылки) бот принимает как обычный запуск.
- `/stop` и кнопка «Отключить напоминания» под сообщениями бота — отключают напоминания.
- Напоминание — не чаще одного раза в сутки в `REMINDER_HOUR_MSK`, только тем, кто запускал бота, не отключил напоминания и ещё не нашёл ни одной концовки. Тестовые аккаунты напоминаний не получают.

## 10. Конфигурация

Переменные окружения — `.env.example`. Обязательные в бою: `BOT_TOKEN`, `SESSION_SECRET`, `ADMIN_TOKEN`, `PUBLIC_URL`, `CABINET_URL`. Необязательные: `SUPERUSER_IDS` — Telegram ID тестовых аккаунтов через запятую, `CONTENT_DIR` — папка контента (по умолчанию `./content`). Остальные имеют значения по умолчанию.
