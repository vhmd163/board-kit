import { BOARD_SIZE, PLAYER_DAN_INDICES, QUAN_INDICES } from './o-an-quan.constants';
import type { OAnQuanBoardState, OAnQuanConfig, OAnQuanDirection, OAnQuanState } from './o-an-quan.types';

export function createInitialBoard(config: OAnQuanConfig): OAnQuanBoardState {
  return {
    cells: Array.from({ length: BOARD_SIZE }, (_, index) => {
      const isQuan = QUAN_INDICES.includes(index as (typeof QUAN_INDICES)[number]);
      return {
        index,
        kind: isQuan ? 'quan' : 'dan',
        ownerSeat: getOwnerSeatByCellIndex(index),
        stones: isQuan ? config.initialQuanStones : config.initialDanStones,
        hasQuanToken: isQuan
      };
    })
  };
}

export function cloneBoard(board: OAnQuanBoardState): OAnQuanBoardState {
  return {
    cells: board.cells.map((cell) => ({ ...cell }))
  };
}

export function nextIndex(currentIndex: number, direction: OAnQuanDirection): number {
  if (direction === 'right') {
    return (currentIndex + 1) % BOARD_SIZE;
  }

  return (currentIndex - 1 + BOARD_SIZE) % BOARD_SIZE;
}

export function getOwnerSeatByCellIndex(cellIndex: number): 0 | 1 | null {
  if ((PLAYER_DAN_INDICES[0] as readonly number[]).includes(cellIndex)) {
    return 0;
  }
  if ((PLAYER_DAN_INDICES[1] as readonly number[]).includes(cellIndex)) {
    return 1;
  }

  return null;
}

export function getOwnedDanIndices(seatIndex: 0 | 1): number[] {
  return [...PLAYER_DAN_INDICES[seatIndex]];
}

export function getPlayerSeat(state: OAnQuanState, playerId: string): 0 | 1 {
  if (state.playerOrder[0] === playerId) {
    return 0;
  }
  if (state.playerOrder[1] === playerId) {
    return 1;
  }

  throw new Error(`Player ${playerId} is not part of this O an quan state.`);
}

export function getOpponentId(state: OAnQuanState, playerId: string): string {
  return state.playerOrder[0] === playerId ? state.playerOrder[1] : state.playerOrder[0];
}

export function countTotalStones(board: OAnQuanBoardState): number {
  return board.cells.reduce((sum, cell) => sum + cell.stones, 0);
}
