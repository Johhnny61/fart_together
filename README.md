# Fart Together

Мультиплеерная 3D-аркада в жанре кооперативного водного рафтинга (до 4 игроков на одном плоту), построенная на **Babylon.js**, **React + Zustand**, **Node.js + TypeScript**, **Colyseus** и **Rapier 3D**.

Игроки держатся за края надувного плота и перемещаются по его периметру (`A`/`D` или `←`/`→`), а затем нажимают `Space` (газ), чтобы толкать плот в противоположном направлении, уворачиваться от ловушек, нажимать кнопки открытия ворот и добираться до финиша через кампанию из 5 уровней.

---

## Содержание

- [Архитектура](#архитектура)
- [Кампания и препятствия](#кампания-и-препятствия)
- [Требования](#требования)
- [Локальный запуск](#локальный-запуск)
- [Проверка, тесты и сборка](#проверка-тесты-и-сборка)
- [Запуск в Docker](#запуск-в-docker)
- [Деплой в продакшен (Render + Vercel)](#деплой-в-продакшен-render--vercel)
- [Переменные окружения и отладка](#переменные-окружения-и-отладка)

---

## Архитектура

Проект организован как `pnpm`-монорепозиторий:

```text
fart_together/
├── apps/
│   ├── client/          # 3D-клиент (Babylon.js + React + Zustand + Colyseus SDK)
│   ├── server/          # Авторитативный сервер (Colyseus + Rapier 3D, 50 Hz)
│   └── web/             # Дополнительный веб-пакет интерфейса
├── packages/
│   ├── shared/          # Общие типы протокола, комнат, уровней и препятствий
│   └── game-config/     # Единая конфигурация физики, сплайн-генератор трасс и 5 уровней
├── Dockerfile.client    # Nginx-образ production-сборки клиента
├── Dockerfile.server    # Node 22-образ авторитативного сервера
└── docker-compose.yml   # Локальный продакшен-стек (:2567 и :8080)
```

### Поток данных и модули

1. **Единый источник правды (`packages/game-config` + `packages/shared`)**:
   - Трассы описываются декларативно набором путевых точек (`waypoints` с шириной `width`, высотой `y` и типом бортов `walled` / `open_drop`) и преобразуются функцией `buildTrackLevel()` / `sampleSplineWaypoints()` в единый набор сегментов для сервера и клиента.
   - Протокол событий (`CLIENT_MESSAGE`, `SERVER_EVENT`), структура состояния и конфиги всех типов препятствий экспортируются из `packages/shared`.

2. **Авторитативный сервер (`apps/server`)**:
   - **`src/server.ts` и `src/main.ts`**: HTTP + WebSocket сервер Colyseus на `0.0.0.0:${PORT || 2567}` с CORS-заголовками и health-check эндпоинтами `GET /` и `GET /health`.
   - **`src/rooms/GameRoom.ts`**: жизненный цикл комнаты (`LOBBY` → `COUNTDOWN` → `RACING` → `DEAD` / `RESPAWNING` → `LEVEL_COMPLETE` → автопереход через 5 секунд на следующий уровень / `CAMPAIGN_COMPLETE`), приём команд игроков, расчёт прогресса и респавна.
   - **`src/simulation/RaftSimulation.ts`**: физический мир **Rapier 3D** (50 Hz). Плот моделируется округлённым цилиндром (`roundCylinder`) с нулевым трением и блокировкой наклонов (`enabledRotations(false, true, false)`). Дно канала строится как единый бесшовный `TriMesh` по сечениям сплайна без стыков и порогов, а борта `walled` — перекрывающимися капсулами с мягким выталкиванием (`applyWallRepulsion`).
   - **`src/obstacles/ServerObstacles.ts`**: серверная логика и коллайдеры препятствий, включая связку `whirlpool_button_arena` → `timed_doors`.

3. **3D-клиент (`apps/client`)**:
   - **`src/game/SceneManager.ts`**: сцена Babylon.js (освещение, тени, линейный туман `fogStart: 150`, `fogEnd: 500`, сфера неба радиусом `2100`, следящая за камерой), цикл обновления физики/сети и обработка горячей клавиши `F3` для отладки коллайдеров.
   - **`src/game/camera/CameraController.ts`**: камера сзади плота по направлению сплайна (`trackForward`) с независимым от вращения плота сглаживанием и клиппингом `minZ = 0.5`, `maxZ = 2500`.
   - **`src/game/levels/LevelVisuals.ts`**: процедурный рендер водного жёлоба (`CreateRibbon`), зелёных трубчатых бортов, терракотового основания, стартовых флагов, 3 арок `CHECKPOINT` и финишной арки.
   - **`src/game/obstacles/ClientObstacles.ts`**: визуализация и синхронизация всех типов препятствий.
   - **`src/game/network/StateInterpolationBuffer.ts`**: буфер интерполяции сетевых снимков сервера для плавного движения плота и бегемотов.
   - **`src/game/debug/ColliderDebugRenderer.ts`**: отрисовка каркасов всех физических коллайдеров Rapier поверх сцены (`F3` или `?debugColliders=1`).
   - **`src/ui/GameOverlays.tsx` и `src/store/gameStore.ts`**: React-интерфейс (главное меню, лобби с выбором уровня, HUD с прогрессом и таймером, экран завершения уровня с автопереходом через 5 сек., мобильное сенсорное управление).

---

## Кампания и препятствия

Кампания состоит из 5 последовательных уровней (по 3 арки `CHECKPOINT` с флажками на каждом):

1. **Canyon Start** (`canyon-start`) — зелёные борта, фиолетовые шипастые балки на поворотах, подвижные ворота и финишный спуск.
2. **Sky Bridges** (`sky-bridges`) — высотные мосты без бортов (`open_drop`) над пропастью, дрейфующие мины-панцири и качающиеся маятники-молоты.
3. **Pinball Rapids** (`pinball-rapids`) — широкие бассейны с вращающимися четырёхлопастными крестовинами, минами и бамперами.
4. **Whirlpool Lock** (`whirlpool-lock`) — спиральный водоворот с красной кнопкой в центре (`whirlpool_button_arena`), открывающей деревянные ворота (`timed_doors`) впереди, и крутые спуски.
5. **The Gauntlet** (`the-gauntlet`) — длинная финальная трасса со всеми типами ловушек и аркой `FINISH`.

### Типы препятствий

- `wall_spikes` — фиолетовые шипастые балки вдоль зелёных бортов (мгновенный вайп + зелёный взрыв частиц).
- `spiked_shell_mine` — красные шипастые мины-панцири с зелёным ободом (статичные и дрейфующие).
- `spinning_cross` — вращающиеся розово-фиолетовые 4-лопастные крестовины с шипами.
- `pendulum_hammer` — качающиеся на арках над водой шипастые цилиндры-молоты.
- `whirlpool_button_arena` и `timed_doors` — водоворот с центральной кнопкой, временно открывающей закрытые деревянные ворота.
- А также `moving_gates`, `spinner`, `pendulum`, `booster`, `current_zone`, `bumper`, `rock`, `whirlpool`.

---

## Требования

- **Node.js** `>= 22.0.0`
- **pnpm** `>= 11.0.0`

---

## Локальный запуск

1. Установите зависимости и создайте `.env`:

```bash
cp .env.example .env
pnpm install
```

2. Запустите сервер и клиент одновременно:

```bash
pnpm dev
```

Либо запускайте сервисы по отдельности:

```bash
pnpm dev:server # Авторитативный сервер на http://localhost:2567 (/health)
pnpm dev:client # Игровой клиент на http://localhost:5173
pnpm dev:web    # Веб-приложение на http://localhost:5174
```

### Проверка мультиплеера локально
Откройте `http://localhost:5173` в 2–4 вкладках браузера, создайте комнату в первой вкладке и подключитесь из остальных по коду комнаты или ссылке `?room=<ROOM_ID>`.

---

## Проверка, тесты и сборка

Перед деплоем или после изменений выполните проверку типов, тесты и сборку всех пакетов:

```bash
pnpm typecheck
pnpm test
pnpm build
```

Запуск скомпилированного сервера локально в production-режиме:

```bash
pnpm --filter @fart-together/server start
```

---

## Запуск в Docker

Сборка и запуск сервера (`:2567`) и клиента (`:8080`) одной командой:

```bash
docker compose up --build -d
```

- Health-check сервера: `GET http://localhost:2567/health` → `{ "status": "ok", "protocolVersion": 1 }`
- Клиент (Nginx): `http://localhost:8080`

---

## Деплой в продакшен (Render + Vercel)

Рекомендуемая схема для продакшена: **Colyseus-сервер на Render** (постоянный WebSocket-процесс) + **статический клиент на Vercel** (CDN).

### 1. Деплой сервера (`apps/server`) на Render

1. Создайте на [Render](https://render.com) новый **Web Service** и подключите репозиторий.
2. Укажите параметры сборки и запуска (из корня монорепозитория):
   - **Environment**: `Node`
   - **Root Directory**: `.` *(корень репозитория, чтобы были доступны `packages/shared` и `packages/game-config`)*
   - **Build Command**:
     ```bash
     pnpm install --frozen-lockfile && pnpm --filter @fart-together/shared build && pnpm --filter @fart-together/game-config build && pnpm --filter @fart-together/server build
     ```
   - **Start Command**:
     ```bash
     pnpm --filter @fart-together/server start
     ```
   - **Health Check Path**: `/health` *(также поддерживается `/` с ответом `200 OK`)*
3. Добавьте переменные окружения в настройках сервиса Render:
   - `NODE_ENV` = `production`
   - `SERVER_HOST` = `0.0.0.0`
   - `PORT` Render задаёт автоматически (сервер читает `process.env.PORT`).
4. После деплоя проверьте `https://<your-render-service>.onrender.com/health` — должен вернуться JSON `{ "status": "ok", "protocolVersion": 1 }`.

> [!NOTE]
> Render автоматически терминирует TLS, поэтому клиенты в продакшене должны подключаться по защищённому протоколу `wss://<your-render-service>.onrender.com`.

### 2. Деплой клиента (`apps/client`) на Vercel

1. Импортируйте репозиторий в [Vercel](https://vercel.com).
2. Настройте **Project Settings → Build and Deployment** (с корнем монорепозитория, чтобы собрались workspace-пакеты):
   - **Framework Preset**: `Vite`
   - **Root Directory**: `.`
   - **Install Command**:
     ```bash
     pnpm install --frozen-lockfile
     ```
   - **Build Command**:
     ```bash
     pnpm --filter @fart-together/shared build && pnpm --filter @fart-together/game-config build && pnpm --filter @fart-together/client build
     ```
   - **Output Directory**:
     ```text
     apps/client/dist
     ```
3. В разделе **Environment Variables** добавьте:
   - `VITE_SERVER_URL` = `wss://<your-render-service>.onrender.com`
4. Задеплойте проект. Клиент автоматически подхватит `import.meta.env.VITE_SERVER_URL` и подключится к серверу Colyseus на Render.

---

## Переменные окружения и отладка

| Переменная | По умолчанию | Описание |
| --- | --- | --- |
| `PORT` | `2567` | HTTP/WebSocket порт сервера Colyseus (fallback: `SERVER_PORT`). |
| `SERVER_HOST` | `0.0.0.0` | Сетевой интерфейс, на котором слушает сервер. |
| `VITE_SERVER_URL` | `ws://localhost:2567` | WebSocket-адрес сервера для браузерного клиента (приоритет у query-параметра `?server=`). |
| `DATABASE_URL` | _(опционально)_ | Зарезервировано для будущего хранения статистики в PostgreSQL. |
| `REDIS_URL` | _(опционально)_ | Зарезервировано для масштабирования комнат через Redis. |

### Инструменты отладки в клиенте
- **Клавиша `F3`** (или `?debugColliders=1` в URL) — включает/выключает отображение каркасов всех физических коллайдеров Rapier 3D поверх 3D-сцены.
- **Query-параметр `?server=wss://...`** — позволяет временно переопределить адрес сервера без пересборки клиента.
