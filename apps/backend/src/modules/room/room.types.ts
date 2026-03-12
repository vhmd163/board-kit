import type { GameEngine } from '@board-kit/game-core';
import type { Room, RoomPlayer, RoomRematchState, RoomRpsChoice } from '@board-kit/shared';

export interface PlayerIdentity {
  playerId: string;
  displayName: string;
}

export interface CreateRoomInput {
  gameType: string;
  maxPlayers?: number;
  config?: Record<string, unknown>;
  host: PlayerIdentity;
}

export interface RoomPreMatchRuntimeState {
  status: 'idle' | 'picking' | 'revealed';
  round: number;
  startedAt: string | null;
  choicesByPlayerId: Record<string, RoomRpsChoice>;
  starterPlayerId: string | null;
  winnerPlayerId: string | null;
  message: string | null;
  lastResolution: {
    round: number;
    resolvedAt: string;
    choicesByPlayerId: Record<string, RoomRpsChoice>;
    winnerPlayerId: string | null;
    message: string;
  } | null;
}

export interface RoomRuntime {
  room: Room;
  players: RoomPlayer[];
  engine: GameEngine;
  gameState: unknown | null;
  rematch: RoomRematchState;
  preMatch: RoomPreMatchRuntimeState;
}
