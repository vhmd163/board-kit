import { QUAN_INDICES } from './o-an-quan.constants';
import type { OAnQuanConfig, OAnQuanState } from './o-an-quan.types';

export function shouldEndByEmptyQuan(state: OAnQuanState): boolean {
  return QUAN_INDICES.every((index) => !state.board.cells[index].hasQuanToken);
}

export function shouldEndByTurnLimit(state: OAnQuanState, config: OAnQuanConfig): boolean {
  return state.turnState.turn >= config.maxTurns;
}
