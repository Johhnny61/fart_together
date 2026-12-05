# Fart Together

Multiplayer 3D co-op water-rafting game built with **Babylon.js**, **React + Zustand**, **Node.js + TypeScript**, **Colyseus**, and **Rapier3D**.

## Architecture

- `apps/client` — Babylon.js Enhanced Stylized 3D client, React/Zustand UI (Main Menu, Lobby, HUD, Settings, Mobile Controls), `AudioManager`, `AssetManager`, and Colyseus `StateInterpolationBuffer`.
- `apps/server` — Authoritative 50 Hz Colyseus + Rapier3D server (`GameRoom`, `LevelManager`, `CheckpointManager`, `FinishZone`, and 8 configurable obstacle components).
- `apps/web` — Web interface package.
- `packages/shared` — Shared client-server protocol types, room phases, obstacle & level configs, and radial gas math.
- `packages/game-config` — Simulation constants and 5 configurable levels (`Training`, `Sharp Turns`, `Gates`, `Spinners`, `Chaos`).

## Requirements

- Node.js `>= 22.0.0`
- pnpm `>= 11.0.0`

## Local Setup & Development

```bash
cp .env.example .env
pnpm install
```

Run server and client together:

```bash
pnpm dev
```

Or run services individually:

```bash
pnpm dev:server # Authoritative server on http://localhost:2567 (/health)
pnpm dev:client # Game client on http://localhost:5173
pnpm dev:web    # Web app on http://localhost:5174
```

To test 4 browser clients locally, open `http://localhost:5173` in 4 tabs, create a room in the first tab, and join via `?room=<ROOM_ID>` or the **Join Room** button in the other tabs.

## Validation & Production Build

```bash
pnpm typecheck
pnpm test
pnpm build
```

Run compiled server in production:

```bash
pnpm --filter @fart-together/server start
```

## Production Deployment (Docker)

Build and start both server (`:2567`) and client (`:8080`) with Docker Compose:

```bash
docker compose up --build -d
```

- Server healthcheck: `GET http://<host>:2567/health` -> `{ "status": "ok", "protocolVersion": 1 }`
- Client static bundle: `http://<host>:8080`

## Server Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `2567` | HTTP/WebSocket port for the Colyseus server (falls back to `SERVER_PORT`). |
| `SERVER_HOST` | `0.0.0.0` | Network interface to bind. |
| `VITE_SERVER_URL` | `ws://localhost:2567` | Default WebSocket endpoint used by browser clients. |
| `DATABASE_URL` | _(optional)_ | Reserved for future PostgreSQL persistence. |
| `REDIS_URL` | _(optional)_ | Reserved for future multi-node presence/scaling. |
