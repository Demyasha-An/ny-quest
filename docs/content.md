# Настройка игры и призов

Манифест `content/content.json` (в окружении — `CONTENT_DIR/content.json`) соответствует `Content` из `src/core/types.ts`. `title` — заголовок, `version` — версия правил, отражённая в `state.contentVersion`. Даты задаются в окружении, не в манифесте. Зафиксируйте правила и ID пулов до начала игры, чтобы результаты оставались сопоставимыми.

| Раздел | Поля и единицы |
|---|---|
| `tapper` | `goal: 1000` нажатий, `points: 10` баллов d3mvpn за завершённый цикл. Один цикл в день по МСК, остаток незавершённого переносится |
| `game` | `attemptsPerDay: 3`, `duration: 30` секунд, `gifts: 20` на попытку |
| `game` | `cooldownMs: 450` между бросками, `flightMs: 350` до приземления: дым проверяется дважды — в момент броска и в момент приземления. `catchRadius.x: 0.075` и `catchRadius.y: 0.14` — зона попадания вокруг дымохода в долях ширины и высоты поля; при пересечении зон берётся ближайший дымоход |
| `referral` | `minTaps: 100` нажатий друга при подтверждённом участии, `inviter: 50` и `invited: 20` баллов, `maxFriends: 10` зачтённых друзей |
| `prizes` | Массив диапазонов мест с отдельными пулами кодов |

Число домов и расписание дыма в манифесте не задаются: они вычисляются из seed попытки в `src/core/targets.ts` (десять домов, период 4–6,5 с, горение 2–3,2 с). Потухшая труба помечается `open: true`; после `duration` все трубы считаются дымящими.

У приза уникальный `id`, включительный диапазон `places: [от, до]`, число кодов `count = до − от + 1`, а также `title`, `description`, `icon` и `benefit`. Диапазоны не должны пересекаться. `benefit` описывает приз, но не создаёт промокод в Rezeis.

| ID пула | Места | Кодов | `benefit` | Промокод Rezeis |
|---|---:|---:|---|---|
| `place-1` | 1 | 1 | `subscription`, `months: 6` | `SUBSCRIPTION`, Супер |
| `place-2` | 2 | 1 | `subscription`, `months: 3` | `SUBSCRIPTION`, Расширенная |
| `place-3` | 3 | 1 | `subscription`, `months: 1` | `SUBSCRIPTION`, Расширенная |
| `places-4-6` | 4–6 | 3 | `days`, `value: 15` | `DURATION 15` |
| `places-7-10` | 7–10 | 4 | `days`, `value: 7` | `DURATION 7` |
| `places-11-20` | 11–20 | 10 | `discount`, `percent: 30` | `PURCHASE_DISCOUNT 30` на продление |

Для первых трёх мест вручную создайте в панели одноразовые коды `SUBSCRIPTION` со снимком нужного тарифа и сроком из таблицы. Остальные пулы можно создать из корня проекта:

```sh
node scripts/promo-pool.mjs --panel https://panel.example.com --prefix NY15 --count 3 --type DURATION --value 15
node scripts/promo-pool.mjs --panel https://panel.example.com --prefix NY7 --count 4 --type DURATION --value 7
node scripts/promo-pool.mjs --panel https://panel.example.com --prefix NY30 --count 10 --type PURCHASE_DISCOUNT --value 30
```

Скрипт предложит войти и сохранит файлы `promo-ny15.txt`, `promo-ny7.txt`, `promo-ny30.txt`. Храните их как секреты. Загрузите по одному коду на строку в соответствующий пул через `POST /admin/codes?kind=<id>&token=<ADMIN_TOKEN>`. Не используйте один код в нескольких пулах. До розыгрыша сверьте остатки в `/admin`: всего нужно 20 действующих кодов. Баллы из реестра переносятся отдельно, без промокодов.
