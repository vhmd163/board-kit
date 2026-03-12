import type { RoomRpsChoice, RoomStatePayload } from './room';

export interface RoomCreatePayload {
  gameType: string;
  maxPlayers?: number;
  config?: Record<string, unknown>;
  displayName: string;
}

export interface RoomJoinPayload {
  roomId: string;
  displayName: string;
}

export interface RoomReadyPayload {
  roomId: string;
  isReady: boolean;
}

export interface RoomStartPayload {
  roomId: string;
}

export interface RoomLeavePayload {
  roomId: string;
}

export interface RoomRematchPayload {
  roomId: string;
  action: 'request' | 'accept';
}

export interface RoomRpsPayload {
  roomId: string;
  choice: RoomRpsChoice;
}

export interface GameActionPayload<TAction = unknown> {
  roomId: string;
  action: TAction;
}

export interface GameErrorPayload {
  message: string;
  code?: string;
}

export interface ClientToPlatformEvents {
  'room.create': (payload: RoomCreatePayload) => void;
  'room.join': (payload: RoomJoinPayload) => void;
  'room.leave': (payload: RoomLeavePayload) => void;
  'room.ready': (payload: RoomReadyPayload) => void;
  'room.start': (payload: RoomStartPayload) => void;
  'room.rematch': (payload: RoomRematchPayload) => void;
  'room.rps': (payload: RoomRpsPayload) => void;
  'game.action': (payload: GameActionPayload) => void;
}

export interface PlatformToClientEvents {
  'room.state': (payload: RoomStatePayload) => void;
  'game.state': (payload: unknown) => void;
  'game.error': (payload: GameErrorPayload) => void;
  'game.finished': (payload: unknown) => void;
}
