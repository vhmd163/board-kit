import type { GameEngine } from '@board-kit/game-core';
import type { RoomPlayer, RoomStatus } from '@board-kit/shared';
import { DEFAULT_O_AN_QUAN_CONFIG } from './o-an-quan.constants';
import { createInitialBoard, getOpponentId, getPlayerSeat } from './o-an-quan.board';
import { shouldEndByEmptyQuan, shouldEndByTurnLimit } from './o-an-quan.endgame';
import { resolvePickAndSow } from './o-an-quan.move';
import { addCapturedScore, createInitialScores, finalizeScores, isPlayerSideEmpty, reseedIfPossible } from './o-an-quan.scoring';
import type { OAnQuanAction, OAnQuanConfig, OAnQuanPublicState, OAnQuanState } from './o-an-quan.types';
import { validateOAnQuanAction } from './o-an-quan.validation';

export class OAnQuanEngine implements GameEngine<OAnQuanState, OAnQuanAction, Partial<OAnQuanConfig>> {
  createInitialState(config: Partial<OAnQuanConfig>, players: RoomPlayer[]): OAnQuanState {
    if (players.length !== 2) {
      throw new Error('O an quan requires exactly 2 players.');
    }

    const orderedPlayers = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const playerOrder: [string, string] = [orderedPlayers[0].playerId, orderedPlayers[1].playerId];
    const mergedConfig = { ...DEFAULT_O_AN_QUAN_CONFIG, ...config };
    const requestedStarter = config.startingPlayerId;
    const startingPlayerId =
      requestedStarter && playerOrder.includes(requestedStarter) ? requestedStarter : playerOrder[0];

    return {
      board: createInitialBoard(mergedConfig),
      turnState: {
        currentPlayerId: startingPlayerId,
        turn: 1
      },
      scoring: {
        byPlayerId: createInitialScores(playerOrder)
      },
      config: mergedConfig,
      status: 'playing',
      playerOrder
    };
  }

  validateAction(state: OAnQuanState, action: OAnQuanAction, playerId: string): boolean {
    return validateOAnQuanAction(state, action, playerId);
  }

  applyAction(state: OAnQuanState, action: OAnQuanAction, playerId: string): OAnQuanState {
    const nextState: OAnQuanState = {
      ...state,
      board: {
        cells: state.board.cells.map((cell) => ({ ...cell }))
      },
      scoring: {
        byPlayerId: { ...state.scoring.byPlayerId }
      },
      turnState: { ...state.turnState }
    };

    if (action.type === 'END_GAME') {
      nextState.status = 'finished';
      finalizeScores(nextState);
      return nextState;
    }

    const { cellIndex, direction } = action.payload;
    const moveResult = resolvePickAndSow(nextState.board, cellIndex, direction);
    nextState.board = moveResult.board;
    addCapturedScore(nextState, playerId, moveResult.captured);

    nextState.lastMove = {
      playerId,
      cellIndex,
      direction,
      captured: moveResult.captured
    };

    const nextPlayerId = getOpponentId(nextState, playerId);
    nextState.turnState.currentPlayerId = nextPlayerId;
    nextState.turnState.turn += 1;

    if (isPlayerSideEmpty(nextState, nextPlayerId) && !reseedIfPossible(nextState, nextPlayerId)) {
      nextState.status = 'finished';
      finalizeScores(nextState);
      return nextState;
    }

    if (shouldEndByEmptyQuan(nextState) || shouldEndByTurnLimit(nextState, nextState.config)) {
      nextState.status = 'finished';
      finalizeScores(nextState);
      return nextState;
    }

    nextState.status = 'playing';
    return nextState;
  }

  getPublicState(state: OAnQuanState, viewerId: string): OAnQuanPublicState {
    const viewerSeat = getPlayerSeat(state, viewerId);

    return {
      ...state,
      viewerId,
      viewerSeat
    };
  }

  getGameStatus(state: OAnQuanState): RoomStatus {
    return state.status;
  }
}
