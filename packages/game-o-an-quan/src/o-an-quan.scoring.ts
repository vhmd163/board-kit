import { getOwnedDanIndices, getPlayerSeat } from './o-an-quan.board';
import { QUAN_INDICES } from './o-an-quan.constants';
import type { OAnQuanState } from './o-an-quan.types';

export function createInitialScores(playerOrder: [string, string]): Record<string, number> {
  return {
    [playerOrder[0]]: 0,
    [playerOrder[1]]: 0
  };
}

export function addCapturedScore(state: OAnQuanState, playerId: string, captured: number): void {
  state.scoring.byPlayerId[playerId] = (state.scoring.byPlayerId[playerId] ?? 0) + captured;
}

export function isPlayerSideEmpty(state: OAnQuanState, playerId: string): boolean {
  const seat = getPlayerSeat(state, playerId);
  const indices = getOwnedDanIndices(seat);

  return indices.every((index) => state.board.cells[index].stones === 0);
}

export function reseedIfPossible(state: OAnQuanState, playerId: string): boolean {
  const score = state.scoring.byPlayerId[playerId] ?? 0;
  if (score < 5) {
    return false;
  }

  const seat = getPlayerSeat(state, playerId);
  const indices = getOwnedDanIndices(seat);

  state.scoring.byPlayerId[playerId] = score - 5;
  for (const index of indices) {
    state.board.cells[index].stones += 1;
  }

  return true;
}

export function finalizeScores(state: OAnQuanState): void {
  const [playerA, playerB] = state.playerOrder;

  for (const [playerId, seat] of [
    [playerA, 0],
    [playerB, 1]
  ] as const) {
    const indices = getOwnedDanIndices(seat);
    let collected = 0;

    for (const index of indices) {
      collected += state.board.cells[index].stones;
      state.board.cells[index].stones = 0;
    }

    state.scoring.byPlayerId[playerId] = (state.scoring.byPlayerId[playerId] ?? 0) + collected;
  }

  const quanTotalFromAliveQuan = QUAN_INDICES.reduce<number>((sum, index) => {
    const cell = state.board.cells[index];
    return cell.hasQuanToken ? sum + cell.stones : sum;
  }, 0);
  state.board.cells[QUAN_INDICES[0]].stones = 0;
  state.board.cells[QUAN_INDICES[1]].stones = 0;

  // Only split stones from Quan cells that still have their big token.
  state.scoring.byPlayerId[playerA] += Math.floor(quanTotalFromAliveQuan / 2);
  state.scoring.byPlayerId[playerB] += Math.ceil(quanTotalFromAliveQuan / 2);

  const playerAScore = state.scoring.byPlayerId[playerA];
  const playerBScore = state.scoring.byPlayerId[playerB];

  if (playerAScore === playerBScore) {
    state.winnerId = undefined;
    return;
  }

  state.winnerId = playerAScore > playerBScore ? playerA : playerB;
}
