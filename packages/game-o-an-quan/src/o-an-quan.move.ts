import { cloneBoard, nextIndex } from './o-an-quan.board';
import { QUAN_CAPTURE_BONUS_SCORE } from './o-an-quan.constants';
import type { OAnQuanBoardState, OAnQuanDirection } from './o-an-quan.types';

const MAX_MOVE_STEPS = 2_000;

export interface OAnQuanMoveResult {
  board: OAnQuanBoardState;
  captured: number;
}

export function resolvePickAndSow(
  board: OAnQuanBoardState,
  cellIndex: number,
  direction: OAnQuanDirection
): OAnQuanMoveResult {
  const nextBoard = cloneBoard(board);
  let hand = nextBoard.cells[cellIndex].stones;
  let currentIndex = cellIndex;
  let captured = 0;
  let safetyCounter = 0;

  nextBoard.cells[cellIndex].stones = 0;

  while (safetyCounter < MAX_MOVE_STEPS) {
    safetyCounter += 1;

    while (hand > 0) {
      currentIndex = nextIndex(currentIndex, direction);
      nextBoard.cells[currentIndex].stones += 1;
      hand -= 1;
    }

    const relayIndex = nextIndex(currentIndex, direction);
    const relayCell = nextBoard.cells[relayIndex];
    if (relayCell.kind === 'dan' && relayCell.stones > 0) {
      hand = relayCell.stones;
      relayCell.stones = 0;
      currentIndex = relayIndex;
      continue;
    }

    const relayIsEffectivelyEmpty =
      relayCell.stones === 0 && (relayCell.kind !== 'quan' || !relayCell.hasQuanToken);
    if (relayIsEffectivelyEmpty) {
      captured += resolveCaptureChain(nextBoard, relayIndex, direction);
    }
    break;
  }

  return {
    board: nextBoard,
    captured
  };
}

function resolveCaptureChain(board: OAnQuanBoardState, emptyIndex: number, direction: OAnQuanDirection): number {
  let cursor = emptyIndex;
  let captured = 0;
  let safetyCounter = 0;

  while (
    board.cells[cursor].stones === 0 &&
    (board.cells[cursor].kind !== 'quan' || !board.cells[cursor].hasQuanToken) &&
    safetyCounter < MAX_MOVE_STEPS
  ) {
    safetyCounter += 1;
    const targetIndex = nextIndex(cursor, direction);
    const targetCell = board.cells[targetIndex];

    const targetHasQuanToken = targetCell.kind === 'quan' && targetCell.hasQuanToken;
    if (targetCell.stones === 0 && !targetHasQuanToken) {
      break;
    }

    captured += targetCell.stones;
    if (targetHasQuanToken) {
      captured += QUAN_CAPTURE_BONUS_SCORE;
      targetCell.hasQuanToken = false;
    }
    targetCell.stones = 0;
    cursor = nextIndex(targetIndex, direction);
  }

  return captured;
}
