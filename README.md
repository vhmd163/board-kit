# Board Kit MVP (O an quan first)

Monorepo fullstack cho nền tảng board game online qua link phòng, với kiến trúc mở rộng bằng game engine plugin. MVP hiện tại implement game đầu tiên: **Ô ăn quan**.

Repo GitHub: `git@github.com:vhmd163/board-kit.git`

## 1) Monorepo structure

```text
apps/
  backend/        # NestJS + Socket.IO server-authoritative
  frontend/       # Next.js client (lobby, room, game UI)
packages/
  shared/         # shared types/events giữa FE và BE
  game-core/      # GameEngine interface + GameRegistry
  game-o-an-quan/ # Ô ăn quan engine + rules modules
```

## 2) Core architecture

### Server-authoritative flow

1. Client emit action (`room.*`, `game.action`).
2. Backend validate action theo room status + game engine.
3. Backend apply action vào server state.
4. Backend broadcast `room.state` / `game.state`.

Client không tự mutate game state.

### Room system (platform layer)

Implemented events:

- `room.create`
- `room.join`
- `room.leave`
- `room.ready`
- `room.start`
- `room.state`

Room runtime do `RoomService` quản lý. `room.gameType` quyết định engine instance nào được attach.

### Game plugin system

`packages/game-core/src/engine.ts`:

```ts
interface GameEngine<TState = any, TAction = any, TConfig = any> {
  createInitialState(config: TConfig, players: RoomPlayer[]): TState;
  validateAction(state: TState, action: TAction, playerId: string): boolean;
  applyAction(state: TState, action: TAction, playerId: string): TState;
  getPublicState(state: TState, viewerId: string): any;
  getGameStatus(state: TState): 'waiting' | 'playing' | 'finished';
}
```

`GameRegistryService` đăng ký engine:

- `o-an-quan` -> `OAnQuanEngine`

## 3) O an quan MVP implementation

Game logic tách riêng thành các lớp:

- `o-an-quan.board.ts`: board model + ownership + traversal
- `o-an-quan.validation.ts`: action validation
- `o-an-quan.move.ts`: pick/sow/capture resolution
- `o-an-quan.scoring.ts`: scoring + reseed + finalize
- `o-an-quan.endgame.ts`: end conditions
- `o-an-quan.engine.ts`: orchestration theo `GameEngine`

### Supported MVP rules

- 2 players
- 10 ô dân + 2 ô quan
- pick ô hợp lệ bên mình + chọn hướng trái/phải
- rải quân + chuyền ô + ăn quân chuỗi cơ bản
- tính điểm theo quân ăn được
- xử lý khi bên đến lượt bị hết dân (reseed từ điểm nếu đủ)
- kết thúc game khi:
  - cả 2 ô quan trống, hoặc
  - chạm turn limit, hoặc
  - người chơi tới lượt không thể reseed

## 4) Frontend layers

### Platform UI

- Lobby page: tạo phòng / join phòng
- Room page: danh sách player, ready/start, copy link, trạng thái phòng

### Game UI by `gameType` (lazy loaded)

- `GameRenderer` dùng dynamic import
- hiện tại hỗ trợ:
  - `o-an-quan` -> `OAnQuanTable`

`OAnQuanTable` dùng Framer Motion cho:

- highlight ô chọn
- animation nhẹ khi số quân thay đổi
- animation panel điểm và end-game

## 5) Redis & PostgreSQL usage

### Redis

- cache runtime room state (`room:{id}:runtime`)
- reconnect/session-friendly runtime persistence (MVP level)

### PostgreSQL

- table `rooms`: room metadata
- table `matches`: match history + final state

Lưu ý: realtime action state vẫn ở memory/Redis, không cập nhật từng action vào PostgreSQL.

## 6) Local run

## Prerequisites

- Node.js 20+
- pnpm 9+
- Docker (để chạy Redis/Postgres local)

## Setup

1. Copy env:

```bash
cp .env.example .env
```

Frontend env:

- Dev (`pnpm dev`): `apps/frontend/.env.local` -> `http://localhost:36732`
- Production build: `apps/frontend/.env.production` -> `https://board-kit-api.duyenvo.xyz`

2. Start infra:

```bash
docker compose up -d
```

3. Install dependencies:

```bash
pnpm install
```

4. Run backend + frontend:

```bash
pnpm dev
```

- Frontend: `http://localhost:36731`
- Backend WS/API: `http://localhost:36732`
- Redis (host port): `localhost:46379`
- PostgreSQL (host port): `localhost:45432`

## Optional checks

```bash
pnpm typecheck
pnpm build
```

## 7) Useful scripts

```bash
pnpm dev            # chạy backend + frontend ở mode development
pnpm --filter backend dev
pnpm --filter frontend dev
pnpm typecheck
pnpm build
```

## 8) How to add next game plugin

1. Tạo package mới: `packages/game-<name>`.
2. Implement `GameEngine` interface.
3. Register vào `GameRegistryService` backend.
4. Thêm UI module frontend và map trong `GameRenderer` bằng dynamic import.

Không cần thay đổi core room/websocket flow.
