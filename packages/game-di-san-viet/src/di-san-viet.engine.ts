import type { GameEngine } from '@board-kit/game-core';
import type { RoomPlayer, RoomStatus } from '@board-kit/shared';
import {
  DI_SAN_VIET_ACTION_IDS,
  DI_SAN_VIET_ACTION_SET,
  DI_SAN_VIET_ACTION_SETS,
  DI_SAN_VIET_ARTISTS,
  DI_SAN_VIET_WIN_APPEAL_POINTS,
  DI_SAN_VIET_WIN_ARTIST_COUNT
} from './di-san-viet.constants';
import type {
  DiSanVietAction,
  DiSanVietActionId,
  DiSanVietArtistId,
  DiSanVietCardInstance,
  DiSanVietConfig,
  DiSanVietPendingCompetitionOffer,
  DiSanVietPendingGiftOffer,
  DiSanVietPlayerRoundRuntimeState,
  DiSanVietPlayerTotals,
  DiSanVietPublicState,
  DiSanVietRoundSummary,
  DiSanVietState
} from './di-san-viet.types';

const ACTION_CARD_COUNT: Record<DiSanVietActionId, number> = {
  secret: 1,
  discard: 2,
  gift: 3,
  competition: 4
};

const PLAY_ACTION_ID_BY_TYPE = {
  PLAY_SECRET: 'secret',
  PLAY_DISCARD: 'discard',
  PLAY_GIFT: 'gift',
  PLAY_COMPETITION: 'competition'
} as const;

const ARTIST_ID_BY_ITEM_TYPE = DI_SAN_VIET_ARTISTS.reduce<Record<string, DiSanVietArtistId>>((accumulator, artist) => {
  accumulator[artist.itemType] = artist.id;
  return accumulator;
}, {});

const ARTIST_POINTS_BY_ID = DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, number>>((accumulator, artist) => {
  accumulator[artist.id] = artist.points;
  return accumulator;
}, {} as Record<DiSanVietArtistId, number>);

export class DiSanVietEngine implements GameEngine<DiSanVietState, DiSanVietAction, Partial<DiSanVietConfig>> {
  createInitialState(config: Partial<DiSanVietConfig>, players: RoomPlayer[]): DiSanVietState {
    if (players.length !== 2) {
      throw new Error('Di sản Việt yêu cầu đúng 2 người chơi.');
    }

    const orderedPlayers = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
    const playerOrder: [string, string] = [orderedPlayers[0].playerId, orderedPlayers[1].playerId];
    const requestedStarter = config.startingPlayerId;
    const startingPlayerId = requestedStarter && playerOrder.includes(requestedStarter) ? requestedStarter : playerOrder[0];
    const actionSet = pickRandomActionSet();
    const { deck, playersById } = setupRoundDeckAndHands(playerOrder, 1);

    const initialState: DiSanVietState = {
      status: 'playing',
      playerOrder,
      round: 1,
      turnIndex: 1,
      currentPlayerId: startingPlayerId,
      roundStarterPlayerId: startingPlayerId,
      actionSetId: actionSet.id,
      deck,
      discardPile: [],
      players: playersById,
      artistOwners: createNeutralArtistOwners(),
      pendingOffer: null,
      lastRoundSummary: null
    };

    this.maybeDrawForPlayerTurn(initialState, startingPlayerId);
    return initialState;
  }

  validateAction(state: DiSanVietState, action: DiSanVietAction, playerId: string): boolean {
    if (state.status !== 'playing') {
      return false;
    }

    if (!state.playerOrder.includes(playerId)) {
      return false;
    }

    if (state.pendingOffer) {
      return this.validatePendingAction(state, action, playerId);
    }

    if (state.currentPlayerId !== playerId) {
      return false;
    }

    if (action.type === 'RESOLVE_GIFT' || action.type === 'RESOLVE_COMPETITION') {
      return false;
    }

    const actionId = PLAY_ACTION_ID_BY_TYPE[action.type];
    if (!actionId) {
      return false;
    }

    const playerState = state.players[playerId];
    if (!playerState || playerState.usedActionIds.includes(actionId)) {
      return false;
    }

    const playerHand = state.players[playerId].hand;

    if (action.type === 'PLAY_SECRET') {
      return this.validateCardSelection(playerHand, [action.payload.cardId], ACTION_CARD_COUNT.secret);
    }

    if (action.type === 'PLAY_DISCARD') {
      return this.validateCardSelection(playerHand, action.payload.cardIds, ACTION_CARD_COUNT.discard);
    }

    if (action.type === 'PLAY_GIFT') {
      return this.validateCardSelection(playerHand, action.payload.cardIds, ACTION_CARD_COUNT.gift);
    }

    const selectedIds = [...action.payload.pairA, ...action.payload.pairB];
    if (!this.validateCardSelection(playerHand, selectedIds, ACTION_CARD_COUNT.competition)) {
      return false;
    }

    return isUnique(selectedIds);
  }

  applyAction(state: DiSanVietState, action: DiSanVietAction, playerId: string): DiSanVietState {
    const nextState = cloneState(state);

    if (action.type === 'PLAY_SECRET') {
      const [secretCard] = takeCardsFromHand(nextState.players[playerId].hand, [action.payload.cardId]);
      nextState.players[playerId].secretCard = secretCard;
      this.markActionAsUsed(nextState, playerId, 'secret');
      this.advanceTurn(nextState, playerId);
      this.finishRoundIfNeeded(nextState);
      return nextState;
    }

    if (action.type === 'PLAY_DISCARD') {
      const discardedCards = takeCardsFromHand(nextState.players[playerId].hand, action.payload.cardIds);
      nextState.discardPile.push(...discardedCards);
      this.markActionAsUsed(nextState, playerId, 'discard');
      this.advanceTurn(nextState, playerId);
      this.finishRoundIfNeeded(nextState);
      return nextState;
    }

    if (action.type === 'PLAY_GIFT') {
      const cards = takeCardsFromHand(nextState.players[playerId].hand, action.payload.cardIds);
      const chooserPlayerId = getOpponentId(nextState.playerOrder, playerId);
      nextState.pendingOffer = {
        kind: 'gift',
        actorPlayerId: playerId,
        chooserPlayerId,
        cards: [cards[0], cards[1], cards[2]]
      };
      this.markActionAsUsed(nextState, playerId, 'gift');
      this.advanceTurn(nextState, playerId);
      this.finishRoundIfNeeded(nextState);
      return nextState;
    }

    if (action.type === 'PLAY_COMPETITION') {
      const selectedIds = [...action.payload.pairA, ...action.payload.pairB];
      const cards = takeCardsFromHand(nextState.players[playerId].hand, selectedIds);
      const chooserPlayerId = getOpponentId(nextState.playerOrder, playerId);
      nextState.pendingOffer = {
        kind: 'competition',
        actorPlayerId: playerId,
        chooserPlayerId,
        pairA: [cards[0], cards[1]],
        pairB: [cards[2], cards[3]]
      };
      this.markActionAsUsed(nextState, playerId, 'competition');
      this.advanceTurn(nextState, playerId);
      this.finishRoundIfNeeded(nextState);
      return nextState;
    }

    if (action.type === 'RESOLVE_GIFT') {
      const pending = nextState.pendingOffer as DiSanVietPendingGiftOffer;
      const chosenCardIndex = pending.cards.findIndex((card) => card.id === action.payload.cardId);
      if (chosenCardIndex < 0) {
        return nextState;
      }

      const chosenCard = pending.cards[chosenCardIndex];
      const actorCards = pending.cards.filter((card) => card.id !== chosenCard.id);
      nextState.players[pending.chooserPlayerId].publicCollected.push(chosenCard);
      nextState.players[pending.actorPlayerId].publicCollected.push(...actorCards);
      nextState.pendingOffer = null;
      this.finishRoundIfNeeded(nextState);
      return nextState;
    }

    const pending = nextState.pendingOffer as DiSanVietPendingCompetitionOffer;
    const chooserGetsPairA = action.payload.pair === 'A';
    const chooserCards = chooserGetsPairA ? pending.pairA : pending.pairB;
    const actorCards = chooserGetsPairA ? pending.pairB : pending.pairA;
    nextState.players[pending.chooserPlayerId].publicCollected.push(...chooserCards);
    nextState.players[pending.actorPlayerId].publicCollected.push(...actorCards);
    nextState.pendingOffer = null;
    this.finishRoundIfNeeded(nextState);

    return nextState;
  }

  getPublicState(state: DiSanVietState, viewerId: string): DiSanVietPublicState {
    const viewerSeat: 0 | 1 = state.playerOrder[0] === viewerId ? 0 : 1;
    const actionSet =
      DI_SAN_VIET_ACTION_SETS.find((setDefinition) => setDefinition.id === state.actionSetId) ?? DI_SAN_VIET_ACTION_SET;
    const totalsByPlayerId = computeTotalsByPlayerId(state.playerOrder, state.artistOwners);

    const publicPlayers = state.playerOrder.reduce<Record<string, DiSanVietPublicState['players'][string]>>((accumulator, playerId) => {
      const runtimePlayer = state.players[playerId];
      accumulator[playerId] = {
        hand: playerId === viewerId ? runtimePlayer.hand.map(cloneCard) : null,
        handCount: runtimePlayer.hand.length,
        usedActionIds: [...runtimePlayer.usedActionIds],
        secretCardCount: runtimePlayer.secretCard ? 1 : 0,
        publicCollected: runtimePlayer.publicCollected.map(cloneCard)
      };
      return accumulator;
    }, {});

    return {
      status: state.status,
      viewerId,
      viewerSeat,
      playerOrder: [...state.playerOrder] as [string, string],
      round: state.round,
      turnIndex: state.turnIndex,
      currentPlayerId: state.currentPlayerId,
      roundStarterPlayerId: state.roundStarterPlayerId,
      actionSet: {
        id: actionSet.id,
        name: actionSet.name,
        actions: actionSet.actions.map((actionDefinition) => ({
          id: actionDefinition.id,
          name: actionDefinition.name,
          shortDescription: actionDefinition.shortDescription,
          cardCount: actionDefinition.cardCount
        }))
      },
      deckCount: state.deck.length,
      discardCount: state.discardPile.length,
      players: publicPlayers,
      artistOwners: { ...state.artistOwners },
      totalsByPlayerId,
      pendingOffer: state.pendingOffer
        ? state.pendingOffer.kind === 'gift'
          ? {
              kind: 'gift',
              actorPlayerId: state.pendingOffer.actorPlayerId,
              chooserPlayerId: state.pendingOffer.chooserPlayerId,
              cards: state.pendingOffer.cards.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance, DiSanVietCardInstance]
            }
          : {
              kind: 'competition',
              actorPlayerId: state.pendingOffer.actorPlayerId,
              chooserPlayerId: state.pendingOffer.chooserPlayerId,
              pairA: state.pendingOffer.pairA.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance],
              pairB: state.pendingOffer.pairB.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance]
            }
        : null,
      lastRoundSummary: state.lastRoundSummary ? cloneRoundSummary(state.lastRoundSummary) : null,
      winnerId: state.winnerId,
      winnerReason: state.winnerReason
    };
  }

  getGameStatus(state: DiSanVietState): RoomStatus {
    return state.status;
  }

  private validatePendingAction(state: DiSanVietState, action: DiSanVietAction, playerId: string): boolean {
    if (!state.pendingOffer) {
      return false;
    }

    if (playerId !== state.pendingOffer.chooserPlayerId) {
      return false;
    }

    if (state.currentPlayerId !== playerId) {
      return false;
    }

    if (state.pendingOffer.kind === 'gift') {
      if (action.type !== 'RESOLVE_GIFT') {
        return false;
      }

      return state.pendingOffer.cards.some((card) => card.id === action.payload.cardId);
    }

    if (action.type !== 'RESOLVE_COMPETITION') {
      return false;
    }

    return action.payload.pair === 'A' || action.payload.pair === 'B';
  }

  private validateCardSelection(hand: DiSanVietCardInstance[], selectedIds: readonly string[], expectedCount: number): boolean {
    if (selectedIds.length !== expectedCount) {
      return false;
    }

    if (!isUnique(selectedIds)) {
      return false;
    }

    return selectedIds.every((cardId) => hand.some((card) => card.id === cardId));
  }

  private maybeDrawForPlayerTurn(state: DiSanVietState, playerId: string): void {
    const playerState = state.players[playerId];
    if (!playerState) {
      return;
    }

    if (playerState.usedActionIds.length >= DI_SAN_VIET_ACTION_IDS.length) {
      return;
    }

    const drawnCard = state.deck.pop();
    if (!drawnCard) {
      return;
    }

    playerState.hand.push(drawnCard);
  }

  private markActionAsUsed(state: DiSanVietState, playerId: string, actionId: DiSanVietActionId): void {
    if (!state.players[playerId].usedActionIds.includes(actionId)) {
      state.players[playerId].usedActionIds.push(actionId);
    }
  }

  private advanceTurn(state: DiSanVietState, actorPlayerId: string): void {
    const nextPlayerId = getOpponentId(state.playerOrder, actorPlayerId);
    state.currentPlayerId = nextPlayerId;
    state.turnIndex += 1;
    this.maybeDrawForPlayerTurn(state, nextPlayerId);
  }

  private finishRoundIfNeeded(state: DiSanVietState): void {
    if (state.pendingOffer) {
      return;
    }

    const hasCompletedAllActions = state.playerOrder.every(
      (playerId) => state.players[playerId].usedActionIds.length === DI_SAN_VIET_ACTION_IDS.length
    );
    if (!hasCompletedAllActions) {
      return;
    }

    const roundSummary = this.resolveRound(state);
    state.lastRoundSummary = roundSummary;

    const winner = resolveWinner(state.playerOrder, roundSummary.totalsByPlayerId);
    if (winner) {
      state.status = 'finished';
      state.winnerId = winner.playerId;
      state.winnerReason = winner.reason;
      return;
    }

    this.prepareNextRound(state);
  }

  private resolveRound(state: DiSanVietState): DiSanVietRoundSummary {
    const revealedSecretByPlayerId: Record<string, DiSanVietCardInstance | null> = {};

    for (const playerId of state.playerOrder) {
      const secretCard = state.players[playerId].secretCard;
      revealedSecretByPlayerId[playerId] = secretCard ? cloneCard(secretCard) : null;
      if (secretCard) {
        state.players[playerId].publicCollected.push(secretCard);
      }
      state.players[playerId].secretCard = null;
    }

    const roundCardCountByArtistId = DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, Record<string, number>>>(
      (accumulator, artist) => {
        accumulator[artist.id] = {
          [state.playerOrder[0]]: 0,
          [state.playerOrder[1]]: 0
        };
        return accumulator;
      },
      {} as Record<DiSanVietArtistId, Record<string, number>>
    );

    for (const playerId of state.playerOrder) {
      for (const card of state.players[playerId].publicCollected) {
        const artistId = ARTIST_ID_BY_ITEM_TYPE[card.itemType] as DiSanVietArtistId;
        roundCardCountByArtistId[artistId][playerId] += 1;
      }
    }

    for (const artist of DI_SAN_VIET_ARTISTS) {
      const firstPlayerId = state.playerOrder[0];
      const secondPlayerId = state.playerOrder[1];
      const firstPlayerCount = roundCardCountByArtistId[artist.id][firstPlayerId];
      const secondPlayerCount = roundCardCountByArtistId[artist.id][secondPlayerId];

      if (firstPlayerCount > secondPlayerCount) {
        state.artistOwners[artist.id] = firstPlayerId;
        continue;
      }

      if (secondPlayerCount > firstPlayerCount) {
        state.artistOwners[artist.id] = secondPlayerId;
        continue;
      }

      state.artistOwners[artist.id] = null;
    }

    const totalsByPlayerId = computeTotalsByPlayerId(state.playerOrder, state.artistOwners);

    return {
      round: state.round,
      revealedSecretByPlayerId,
      roundCardCountByArtistId,
      artistOwners: { ...state.artistOwners },
      totalsByPlayerId
    };
  }

  private prepareNextRound(state: DiSanVietState): void {
    const nextStarterPlayerId = getOpponentId(state.playerOrder, state.roundStarterPlayerId);
    const nextRound = state.round + 1;
    const { deck, playersById } = setupRoundDeckAndHands(state.playerOrder, nextRound);

    state.round = nextRound;
    state.turnIndex = 1;
    state.roundStarterPlayerId = nextStarterPlayerId;
    state.currentPlayerId = nextStarterPlayerId;
    state.deck = deck;
    state.discardPile = [];
    state.players = playersById;
    state.pendingOffer = null;
    state.status = 'playing';
    this.maybeDrawForPlayerTurn(state, nextStarterPlayerId);
  }
}

function pickRandomActionSet(): (typeof DI_SAN_VIET_ACTION_SETS)[number] {
  const randomIndex = Math.floor(Math.random() * DI_SAN_VIET_ACTION_SETS.length);
  return DI_SAN_VIET_ACTION_SETS[randomIndex] ?? DI_SAN_VIET_ACTION_SET;
}

function createNeutralArtistOwners(): Record<DiSanVietArtistId, string | null> {
  return DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, string | null>>((accumulator, artist) => {
    accumulator[artist.id] = null;
    return accumulator;
  }, {} as Record<DiSanVietArtistId, string | null>);
}

function setupRoundDeckAndHands(
  playerOrder: [string, string],
  round: number
): {
  deck: DiSanVietCardInstance[];
  playersById: Record<string, DiSanVietPlayerRoundRuntimeState>;
} {
  const deck = createShuffledDeck(round);
  const playersById: Record<string, DiSanVietPlayerRoundRuntimeState> = {
    [playerOrder[0]]: createRoundPlayerState(),
    [playerOrder[1]]: createRoundPlayerState()
  };

  for (let drawIndex = 0; drawIndex < 6; drawIndex += 1) {
    for (const playerId of playerOrder) {
      const drawnCard = deck.pop();
      if (!drawnCard) {
        throw new Error('Deck không đủ bài để chia đầu vòng.');
      }
      playersById[playerId].hand.push(drawnCard);
    }
  }

  return {
    deck,
    playersById
  };
}

function createRoundPlayerState(): DiSanVietPlayerRoundRuntimeState {
  return {
    hand: [],
    usedActionIds: [],
    secretCard: null,
    publicCollected: []
  };
}

function createShuffledDeck(round: number): DiSanVietCardInstance[] {
  const cards: DiSanVietCardInstance[] = [];

  for (const artist of DI_SAN_VIET_ARTISTS) {
    for (let index = 0; index < artist.itemCount; index += 1) {
      cards.push({
        id: `r${round}-${artist.itemType}-${index + 1}`,
        itemType: artist.itemType
      });
    }
  }

  return shuffle(cards);
}

function shuffle<TValue>(values: TValue[]): TValue[] {
  const cloned = [...values];

  for (let index = cloned.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const current = cloned[index];
    cloned[index] = cloned[swapIndex];
    cloned[swapIndex] = current;
  }

  return cloned;
}

function cloneCard(card: DiSanVietCardInstance): DiSanVietCardInstance {
  return {
    id: card.id,
    itemType: card.itemType
  };
}

function cloneRoundSummary(summary: DiSanVietRoundSummary): DiSanVietRoundSummary {
  const clonedRoundCardCountByArtistId = DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, Record<string, number>>>(
    (accumulator, artist) => {
      accumulator[artist.id] = { ...summary.roundCardCountByArtistId[artist.id] };
      return accumulator;
    },
    {} as Record<DiSanVietArtistId, Record<string, number>>
  );

  const clonedRevealedSecretByPlayerId = Object.entries(summary.revealedSecretByPlayerId).reduce<
    Record<string, DiSanVietCardInstance | null>
  >((accumulator, [playerId, card]) => {
    accumulator[playerId] = card ? cloneCard(card) : null;
    return accumulator;
  }, {});

  const clonedTotalsByPlayerId = Object.entries(summary.totalsByPlayerId).reduce<Record<string, DiSanVietPlayerTotals>>(
    (accumulator, [playerId, totals]) => {
      accumulator[playerId] = {
        artistCount: totals.artistCount,
        appealPoints: totals.appealPoints
      };
      return accumulator;
    },
    {}
  );

  return {
    round: summary.round,
    revealedSecretByPlayerId: clonedRevealedSecretByPlayerId,
    roundCardCountByArtistId: clonedRoundCardCountByArtistId,
    artistOwners: { ...summary.artistOwners },
    totalsByPlayerId: clonedTotalsByPlayerId
  };
}

function takeCardsFromHand(hand: DiSanVietCardInstance[], selectedIds: readonly string[]): DiSanVietCardInstance[] {
  const takenCards: DiSanVietCardInstance[] = [];

  for (const cardId of selectedIds) {
    const cardIndex = hand.findIndex((card) => card.id === cardId);
    if (cardIndex < 0) {
      throw new Error('Không tìm thấy lá bài trong tay người chơi.');
    }

    const [takenCard] = hand.splice(cardIndex, 1);
    takenCards.push(takenCard);
  }

  return takenCards;
}

function isUnique(values: readonly string[]): boolean {
  return new Set(values).size === values.length;
}

function getOpponentId(playerOrder: [string, string], playerId: string): string {
  if (playerOrder[0] === playerId) {
    return playerOrder[1];
  }

  return playerOrder[0];
}

function cloneState(state: DiSanVietState): DiSanVietState {
  const clonedPlayers = state.playerOrder.reduce<Record<string, DiSanVietPlayerRoundRuntimeState>>((accumulator, playerId) => {
    const player = state.players[playerId];
    accumulator[playerId] = {
      hand: player.hand.map(cloneCard),
      usedActionIds: [...player.usedActionIds],
      secretCard: player.secretCard ? cloneCard(player.secretCard) : null,
      publicCollected: player.publicCollected.map(cloneCard)
    };
    return accumulator;
  }, {});

  return {
    ...state,
    playerOrder: [...state.playerOrder] as [string, string],
    deck: state.deck.map(cloneCard),
    discardPile: state.discardPile.map(cloneCard),
    players: clonedPlayers,
    artistOwners: { ...state.artistOwners },
    pendingOffer: state.pendingOffer
      ? state.pendingOffer.kind === 'gift'
        ? {
            kind: 'gift',
            actorPlayerId: state.pendingOffer.actorPlayerId,
            chooserPlayerId: state.pendingOffer.chooserPlayerId,
            cards: state.pendingOffer.cards.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance, DiSanVietCardInstance]
          }
        : {
            kind: 'competition',
            actorPlayerId: state.pendingOffer.actorPlayerId,
            chooserPlayerId: state.pendingOffer.chooserPlayerId,
            pairA: state.pendingOffer.pairA.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance],
            pairB: state.pendingOffer.pairB.map(cloneCard) as [DiSanVietCardInstance, DiSanVietCardInstance]
          }
      : null,
    lastRoundSummary: state.lastRoundSummary ? cloneRoundSummary(state.lastRoundSummary) : null
  };
}

function computeTotalsByPlayerId(
  playerOrder: [string, string],
  artistOwners: Record<DiSanVietArtistId, string | null>
): Record<string, DiSanVietPlayerTotals> {
  const totalsByPlayerId: Record<string, DiSanVietPlayerTotals> = {
    [playerOrder[0]]: {
      artistCount: 0,
      appealPoints: 0
    },
    [playerOrder[1]]: {
      artistCount: 0,
      appealPoints: 0
    }
  };

  for (const artist of DI_SAN_VIET_ARTISTS) {
    const ownerPlayerId = artistOwners[artist.id];
    if (!ownerPlayerId) {
      continue;
    }

    totalsByPlayerId[ownerPlayerId].artistCount += 1;
    totalsByPlayerId[ownerPlayerId].appealPoints += ARTIST_POINTS_BY_ID[artist.id];
  }

  return totalsByPlayerId;
}

function resolveWinner(
  playerOrder: [string, string],
  totalsByPlayerId: Record<string, DiSanVietPlayerTotals>
): { playerId: string; reason: 'artists' | 'appeal' | 'appeal-over-artists' | 'tiebreak' } | null {
  const firstPlayerId = playerOrder[0];
  const secondPlayerId = playerOrder[1];

  const firstPlayerHasArtistWin = totalsByPlayerId[firstPlayerId].artistCount >= DI_SAN_VIET_WIN_ARTIST_COUNT;
  const secondPlayerHasArtistWin = totalsByPlayerId[secondPlayerId].artistCount >= DI_SAN_VIET_WIN_ARTIST_COUNT;
  const firstPlayerHasAppealWin = totalsByPlayerId[firstPlayerId].appealPoints >= DI_SAN_VIET_WIN_APPEAL_POINTS;
  const secondPlayerHasAppealWin = totalsByPlayerId[secondPlayerId].appealPoints >= DI_SAN_VIET_WIN_APPEAL_POINTS;

  const firstPlayerTriggered = firstPlayerHasArtistWin || firstPlayerHasAppealWin;
  const secondPlayerTriggered = secondPlayerHasArtistWin || secondPlayerHasAppealWin;

  if (!firstPlayerTriggered && !secondPlayerTriggered) {
    return null;
  }

  if (firstPlayerHasArtistWin && secondPlayerHasAppealWin && !firstPlayerHasAppealWin && !secondPlayerHasArtistWin) {
    return {
      playerId: secondPlayerId,
      reason: 'appeal-over-artists'
    };
  }

  if (secondPlayerHasArtistWin && firstPlayerHasAppealWin && !secondPlayerHasAppealWin && !firstPlayerHasArtistWin) {
    return {
      playerId: firstPlayerId,
      reason: 'appeal-over-artists'
    };
  }

  if (firstPlayerTriggered && !secondPlayerTriggered) {
    return {
      playerId: firstPlayerId,
      reason: firstPlayerHasAppealWin ? 'appeal' : 'artists'
    };
  }

  if (secondPlayerTriggered && !firstPlayerTriggered) {
    return {
      playerId: secondPlayerId,
      reason: secondPlayerHasAppealWin ? 'appeal' : 'artists'
    };
  }

  if (firstPlayerHasAppealWin !== secondPlayerHasAppealWin) {
    return {
      playerId: firstPlayerHasAppealWin ? firstPlayerId : secondPlayerId,
      reason: 'appeal'
    };
  }

  if (firstPlayerHasArtistWin !== secondPlayerHasArtistWin) {
    return {
      playerId: firstPlayerHasArtistWin ? firstPlayerId : secondPlayerId,
      reason: 'artists'
    };
  }

  if (totalsByPlayerId[firstPlayerId].appealPoints !== totalsByPlayerId[secondPlayerId].appealPoints) {
    return {
      playerId:
        totalsByPlayerId[firstPlayerId].appealPoints > totalsByPlayerId[secondPlayerId].appealPoints
          ? firstPlayerId
          : secondPlayerId,
      reason: 'tiebreak'
    };
  }

  if (totalsByPlayerId[firstPlayerId].artistCount !== totalsByPlayerId[secondPlayerId].artistCount) {
    return {
      playerId:
        totalsByPlayerId[firstPlayerId].artistCount > totalsByPlayerId[secondPlayerId].artistCount
          ? firstPlayerId
          : secondPlayerId,
      reason: 'tiebreak'
    };
  }

  return {
    playerId: firstPlayerId,
    reason: 'tiebreak'
  };
}
