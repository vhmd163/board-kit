import type { RoomStatus } from '@board-kit/shared';

export type OAnQuanDirection = 'left' | 'right';

export type OAnQuanAction =
  | {
      type: 'PICK_CELL';
      payload: {
        cellIndex: number;
        direction: OAnQuanDirection;
      };
    }
  | {
      type: 'END_GAME';
    };

export interface OAnQuanConfig {
  initialDanStones: number;
  initialQuanStones: number;
  maxTurns: number;
  startingPlayerId?: string;
}

export interface OAnQuanCell {
  index: number;
  kind: 'dan' | 'quan';
  ownerSeat: 0 | 1 | null;
  stones: number;
  hasQuanToken: boolean;
}

export interface OAnQuanBoardState {
  cells: OAnQuanCell[];
}

export interface OAnQuanTurnState {
  currentPlayerId: string;
  turn: number;
}

export interface OAnQuanScoreState {
  byPlayerId: Record<string, number>;
}

export interface OAnQuanState {
  board: OAnQuanBoardState;
  turnState: OAnQuanTurnState;
  scoring: OAnQuanScoreState;
  config: OAnQuanConfig;
  status: RoomStatus;
  playerOrder: [string, string];
  winnerId?: string;
  lastMove?: {
    playerId: string;
    cellIndex: number;
    direction: OAnQuanDirection;
    captured: number;
  };
}

export interface OAnQuanPublicState extends OAnQuanState {
  viewerId: string;
  viewerSeat: 0 | 1;
}
