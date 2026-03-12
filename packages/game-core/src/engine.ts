import type { RoomPlayer, RoomStatus } from '@board-kit/shared';

export interface GameEngine<TState = unknown, TAction = unknown, TConfig = unknown> {
  createInitialState(config: TConfig, players: RoomPlayer[]): TState;
  validateAction(state: TState, action: TAction, playerId: string): boolean;
  applyAction(state: TState, action: TAction, playerId: string): TState;
  getPublicState(state: TState, viewerId: string): unknown;
  getGameStatus(state: TState): RoomStatus;
}

export type GameEngineFactory = () => GameEngine;
