## Tech Stack & Tooling
- **Monorepo & Runtime**: `pnpm` (`>= 11.0.0`), **Node.js** `>= 22.0.0`, **TypeScript**
- **Client (`apps/client`, `apps/web`)**: Babylon.js, React, Zustand, Vite, Colyseus SDK
- **Server (`apps/server`)**: Node.js, Colyseus (`0.0.0.0:2567`), Rapier 3D (`@dimforge/rapier3d-compat`, 50 Hz)
- **Shared Packages**: `@fart-together/shared` (protocol/types), `@fart-together/game-config` (physics & levels)
- **Containers & Deploy**: Docker (`Dockerfile.client`, `Dockerfile.server`, `docker-compose.yml`), Render + Vercel

## Commands
- Install deps: `pnpm install`
- Run dev (all): `pnpm dev`
- Run dev (single): `pnpm dev:server` | `pnpm dev:client` | `pnpm dev:web`
- Typecheck: `pnpm typecheck`
- Tests: `pnpm test`
- Build all: `pnpm build`
- Build package: `pnpm --filter @fart-together/<name> build`
- Start prod server: `pnpm --filter @fart-together/server start`
- Docker local prod: `docker compose up --build -d`

## Repository Layout
```text
apps/client/src/     # game/ (SceneManager, camera, levels, obstacles, network, debug), ui/, store/
apps/server/src/     # server.ts, main.ts, rooms/GameRoom.ts, simulation/RaftSimulation.ts, obstacles/
apps/web/            # Auxiliary web UI package
packages/shared/     # Protocol events (CLIENT_MESSAGE, SERVER_EVENT), room & obstacle schemas
packages/game-config/# Physics constants, spline track builder, 5-level campaign definitions
Architecture Rules
Shared Contracts First: Keep protocol messages, state shapes, obstacle configs, physics tuning, and spline generators (buildTrackLevel, sampleSplineWaypoints) strictly in packages/shared and packages/game-config. Never duplicate track math or impulse formulas in client or server.

Authoritative Server Simulation: GameRoom.ts owns match lifecycle (LOBBY -> COUNTDOWN -> RACING -> RESPAWNING -> LEVEL_COMPLETE -> CAMPAIGN_COMPLETE), checkpoints, and respawns; RaftSimulation.ts runs Rapier 3D at 50 Hz. Client code only buffers snapshots (StateInterpolationBuffer.ts), interpolates visuals, and renders.

Seamless Track & Collider Parity: Generate track floors as continuous TriMesh/ribbon surfaces without stepped seams, use zero-friction overlapping capsules for walled borders, and keep ServerObstacles.ts colliders aligned with ClientObstacles.ts meshes (inspectable via F3 / ColliderDebugRenderer.ts).

Workspace Dependency Order: Build @fart-together/shared and @fart-together/game-config before building @fart-together/server or @fart-together/client.

Environment Parity: Server must run in-memory without mandatory PostgreSQL/Redis (DATABASE_URL/REDIS_URL are optional) and read PORT (0.0.0.0) + VITE_SERVER_URL (ws:// / wss://).

Token & Context Economy
Search Over Full Reads: Use symbol lookup and grep (rg) to locate definitions; never read large files end-to-end when a slice suffices.

Blocked Files & Dirs: Never open pnpm-lock.yaml, package-lock.json, yarn.lock, node_modules/, dist/, build/, .vite/, .turbo/, coverage/, or minified/binary files (*.min.*, *.glb).

Terse Responses: Skip pre-tool plan recaps and never output full contents of edited files.

Minimal Diffs: Edit only the lines needed to solve the task; do not refactor or reformat unrelated code.

Strict Output Caps: Truncate terminal logs, test runs, SQL outputs, and DOM/scene dumps (e.g., | tail -n 50).

Two-Strike Escalation: Stop after 2 failed attempts on the same error, summarize what failed, and ask the user how to proceed.