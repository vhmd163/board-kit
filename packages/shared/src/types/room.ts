export type RoomStatus = 'waiting' | 'playing' | 'finished';

export type RoomRpsChoice = 'rock' | 'paper' | 'scissors';

export interface Room {
  id: string;
  gameType: string;
  status: RoomStatus;
  hostId: string;
  maxPlayers: number;
  config: Record<string, unknown>;
  createdAt: string;
}

export interface RoomPlayer {
  roomId: string;
  playerId: string;
  seatIndex: number;
  displayName: string;
  isReady: boolean;
  isConnected: boolean;
}

export interface RoomRematchState {
  requestedByPlayerId: string | null;
  requestedAt: string | null;
}

export interface RoomPreMatchState {
  status: 'idle' | 'picking' | 'revealed';
  round: number;
  startedAt: string | null;
  myChoice: RoomRpsChoice | null;
  submittedPlayerIds: string[];
  choicesByPlayerId: Partial<Record<string, RoomRpsChoice>>;
  starterPlayerId: string | null;
  winnerPlayerId: string | null;
  message: string | null;
  lastResolution: {
    round: number;
    resolvedAt: string;
    choicesByPlayerId: Partial<Record<string, RoomRpsChoice>>;
    winnerPlayerId: string | null;
    message: string;
  } | null;
}

export interface RoomStatePayload {
  room: Room;
  players: RoomPlayer[];
  gameState: unknown | null;
  rematch: RoomRematchState;
  preMatch: RoomPreMatchState;
}
