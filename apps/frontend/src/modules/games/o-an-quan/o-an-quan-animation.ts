import { QUAN_CAPTURE_BONUS_SCORE, QUAN_INDICES, type OAnQuanDirection } from '@board-kit/game-o-an-quan';

const MAX_MOVE_STEPS = 2_000;

export type SowReplayStepKind = 'drop' | 'pickup' | 'pause';

export interface SowReplayStep {
  kind: SowReplayStepKind;
  cellIndex: number;
}

export interface CapturedCellsResult {
  capturedCellIndices: number[];
  capturedStones: number;
  captureSteps: Array<{
    emptyIndex: number;
    targetIndex: number;
    capturedStones: number;
  }>;
}

interface CaptureSimulationOptions {
  hasQuanTokenByIndex?: Partial<Record<number, boolean>>;
}

function hasQuanTokenAt(
  quanTokenByIndex: Partial<Record<number, boolean>>,
  cellIndex: number
): boolean {
  if (!QUAN_INDICES.includes(cellIndex as (typeof QUAN_INDICES)[number])) {
    return false;
  }

  return quanTokenByIndex[cellIndex] ?? true;
}

export function nextCellIndex(currentIndex: number, direction: OAnQuanDirection, boardSize: number): number {
  if (direction === 'right') {
    return (currentIndex + 1) % boardSize;
  }

  return (currentIndex - 1 + boardSize) % boardSize;
}

export function buildSowReplaySteps(
  stonesByCell: number[],
  startCellIndex: number,
  direction: OAnQuanDirection,
  options?: CaptureSimulationOptions
): SowReplayStep[] {
  if (stonesByCell.length === 0) {
    return [];
  }

  const board = [...stonesByCell];
  const quanTokenByIndex = options?.hasQuanTokenByIndex ?? {};
  let hand = board[startCellIndex] ?? 0;
  let currentIndex = startCellIndex;
  let safetyCounter = 0;
  const steps: SowReplayStep[] = [];

  if (hand <= 0) {
    return steps;
  }

  board[startCellIndex] = 0;

  while (safetyCounter < MAX_MOVE_STEPS) {
    safetyCounter += 1;

    while (hand > 0) {
      currentIndex = nextCellIndex(currentIndex, direction, board.length);
      board[currentIndex] += 1;
      hand -= 1;
      steps.push({
        kind: 'drop',
        cellIndex: currentIndex
      });
    }

    const relayIndex = nextCellIndex(currentIndex, direction, board.length);
    const relayStones = board[relayIndex];
    const relayHasQuanToken = hasQuanTokenAt(quanTokenByIndex, relayIndex);
    const canPickupRelay = relayStones > 0 && !QUAN_INDICES.includes(relayIndex as (typeof QUAN_INDICES)[number]);
    if (canPickupRelay) {
      steps.push({
        kind: 'pickup',
        cellIndex: relayIndex
      });
      steps.push({
        kind: 'pause',
        cellIndex: relayIndex
      });

      hand = relayStones;
      board[relayIndex] = 0;
      currentIndex = relayIndex;
      continue;
    }

    const relayIsEmptyForCapture = relayStones === 0 && !relayHasQuanToken;
    if (!relayIsEmptyForCapture) {
      break;
    }

    break;
  }

  return steps;
}

export function resolveCapturedCells(
  stonesByCell: number[],
  startCellIndex: number,
  direction: OAnQuanDirection,
  options?: CaptureSimulationOptions
): CapturedCellsResult {
  if (stonesByCell.length === 0) {
    return {
      capturedCellIndices: [],
      capturedStones: 0,
      captureSteps: []
    };
  }

  const board = [...stonesByCell];
  const quanTokenByIndex: Partial<Record<number, boolean>> = {
    ...(options?.hasQuanTokenByIndex ?? {})
  };
  let hand = board[startCellIndex] ?? 0;
  let currentIndex = startCellIndex;
  let safetyCounter = 0;
  const capturedCellIndices: number[] = [];
  let capturedStones = 0;
  const captureSteps: CapturedCellsResult['captureSteps'] = [];

  if (hand <= 0) {
    return {
      capturedCellIndices,
      capturedStones,
      captureSteps
    };
  }

  board[startCellIndex] = 0;

  while (safetyCounter < MAX_MOVE_STEPS) {
    safetyCounter += 1;

    while (hand > 0) {
      currentIndex = nextCellIndex(currentIndex, direction, board.length);
      board[currentIndex] += 1;
      hand -= 1;
    }

    const relayIndex = nextCellIndex(currentIndex, direction, board.length);
    const relayStones = board[relayIndex];
    const relayHasQuanToken = hasQuanTokenAt(quanTokenByIndex, relayIndex);
    const canPickupRelay = relayStones > 0 && !QUAN_INDICES.includes(relayIndex as (typeof QUAN_INDICES)[number]);
    if (canPickupRelay) {
      hand = relayStones;
      board[relayIndex] = 0;
      currentIndex = relayIndex;
      continue;
    }

    const relayIsEmptyForCapture = relayStones === 0 && !relayHasQuanToken;
    if (!relayIsEmptyForCapture) {
      break;
    }

    let cursor = relayIndex;
    while (board[cursor] === 0 && !hasQuanTokenAt(quanTokenByIndex, cursor) && safetyCounter < MAX_MOVE_STEPS) {
      safetyCounter += 1;
      const targetIndex = nextCellIndex(cursor, direction, board.length);
      const targetStones = board[targetIndex];
      const targetHasQuanToken = hasQuanTokenAt(quanTokenByIndex, targetIndex);
      if (targetStones === 0 && !targetHasQuanToken) {
        break;
      }

      capturedCellIndices.push(targetIndex);
      capturedStones += targetStones;
      if (targetHasQuanToken) {
        capturedStones += QUAN_CAPTURE_BONUS_SCORE;
        quanTokenByIndex[targetIndex] = false;
      }
      captureSteps.push({
        emptyIndex: cursor,
        targetIndex,
        capturedStones: targetStones
      });
      board[targetIndex] = 0;
      cursor = nextCellIndex(targetIndex, direction, board.length);
    }

    break;
  }

  return {
    capturedCellIndices,
    capturedStones,
    captureSteps
  };
}
