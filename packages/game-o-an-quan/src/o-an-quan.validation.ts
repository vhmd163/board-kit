import { getOwnedDanIndices, getPlayerSeat } from './o-an-quan.board';
import type { OAnQuanAction, OAnQuanState } from './o-an-quan.types';

export function validateOAnQuanAction(state: OAnQuanState, action: OAnQuanAction, playerId: string): boolean {
  if (state.status !== 'playing') {
    return false;
  }

  if (state.turnState.currentPlayerId !== playerId) {
    return false;
  }

  if (action.type === 'END_GAME') {
    return true;
  }

  if (action.type !== 'PICK_CELL') {
    return false;
  }

  const playerSeat = getPlayerSeat(state, playerId);
  const ownedIndices = getOwnedDanIndices(playerSeat);

  if (!ownedIndices.includes(action.payload.cellIndex)) {
    return false;
  }

  const selectedCell = state.board.cells[action.payload.cellIndex];
  if (!selectedCell || selectedCell.kind !== 'dan') {
    return false;
  }

  return selectedCell.stones > 0;
}
