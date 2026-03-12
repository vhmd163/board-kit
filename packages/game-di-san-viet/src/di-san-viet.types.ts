import type { RoomStatus } from '@board-kit/shared';
import { DI_SAN_VIET_ACTION_IDS, DI_SAN_VIET_ARTISTS } from './di-san-viet.constants';

export type DiSanVietActionId = (typeof DI_SAN_VIET_ACTION_IDS)[number];
export type DiSanVietArtistId = (typeof DI_SAN_VIET_ARTISTS)[number]['id'];
export type DiSanVietItemType = (typeof DI_SAN_VIET_ARTISTS)[number]['itemType'];

export interface DiSanVietConfig {
  startingPlayerId?: string;
}

export interface DiSanVietCardInstance {
  id: string;
  itemType: DiSanVietItemType;
}

export type DiSanVietAction =
  | {
      type: 'PLAY_SECRET';
      payload: {
        cardId: string;
      };
    }
  | {
      type: 'PLAY_DISCARD';
      payload: {
        cardIds: [string, string];
      };
    }
  | {
      type: 'PLAY_GIFT';
      payload: {
        cardIds: [string, string, string];
      };
    }
  | {
      type: 'PLAY_COMPETITION';
      payload: {
        pairA: [string, string];
        pairB: [string, string];
      };
    }
  | {
      type: 'RESOLVE_GIFT';
      payload: {
        cardId: string;
      };
    }
  | {
      type: 'RESOLVE_COMPETITION';
      payload: {
        pair: 'A' | 'B';
      };
    };

export interface DiSanVietPlayerRoundRuntimeState {
  hand: DiSanVietCardInstance[];
  usedActionIds: DiSanVietActionId[];
  secretCard: DiSanVietCardInstance | null;
  publicCollected: DiSanVietCardInstance[];
}

export interface DiSanVietPendingGiftOffer {
  kind: 'gift';
  actorPlayerId: string;
  chooserPlayerId: string;
  cards: [DiSanVietCardInstance, DiSanVietCardInstance, DiSanVietCardInstance];
}

export interface DiSanVietPendingCompetitionOffer {
  kind: 'competition';
  actorPlayerId: string;
  chooserPlayerId: string;
  pairA: [DiSanVietCardInstance, DiSanVietCardInstance];
  pairB: [DiSanVietCardInstance, DiSanVietCardInstance];
}

export type DiSanVietPendingOffer = DiSanVietPendingGiftOffer | DiSanVietPendingCompetitionOffer;

export interface DiSanVietPlayerTotals {
  artistCount: number;
  appealPoints: number;
}

export interface DiSanVietRoundSummary {
  round: number;
  revealedSecretByPlayerId: Record<string, DiSanVietCardInstance | null>;
  roundCardCountByArtistId: Record<DiSanVietArtistId, Record<string, number>>;
  artistOwners: Record<DiSanVietArtistId, string | null>;
  totalsByPlayerId: Record<string, DiSanVietPlayerTotals>;
}

export interface DiSanVietState {
  status: RoomStatus;
  playerOrder: [string, string];
  round: number;
  turnIndex: number;
  currentPlayerId: string;
  roundStarterPlayerId: string;
  actionSetId: string;
  deck: DiSanVietCardInstance[];
  discardPile: DiSanVietCardInstance[];
  players: Record<string, DiSanVietPlayerRoundRuntimeState>;
  artistOwners: Record<DiSanVietArtistId, string | null>;
  pendingOffer: DiSanVietPendingOffer | null;
  lastRoundSummary: DiSanVietRoundSummary | null;
  winnerId?: string;
  winnerReason?: 'artists' | 'appeal' | 'appeal-over-artists' | 'tiebreak';
}

export interface DiSanVietPublicPlayerState {
  hand: DiSanVietCardInstance[] | null;
  handCount: number;
  usedActionIds: DiSanVietActionId[];
  secretCardCount: number;
  publicCollected: DiSanVietCardInstance[];
}

export interface DiSanVietPublicActionDefinition {
  id: DiSanVietActionId;
  name: string;
  shortDescription: string;
  cardCount: number;
}

export interface DiSanVietPublicActionSet {
  id: string;
  name: string;
  actions: DiSanVietPublicActionDefinition[];
}

export type DiSanVietPublicPendingOffer =
  | {
      kind: 'gift';
      actorPlayerId: string;
      chooserPlayerId: string;
      cards: [DiSanVietCardInstance, DiSanVietCardInstance, DiSanVietCardInstance];
    }
  | {
      kind: 'competition';
      actorPlayerId: string;
      chooserPlayerId: string;
      pairA: [DiSanVietCardInstance, DiSanVietCardInstance];
      pairB: [DiSanVietCardInstance, DiSanVietCardInstance];
    };

export interface DiSanVietPublicState {
  status: RoomStatus;
  viewerId: string;
  viewerSeat: 0 | 1;
  playerOrder: [string, string];
  round: number;
  turnIndex: number;
  currentPlayerId: string;
  roundStarterPlayerId: string;
  actionSet: DiSanVietPublicActionSet;
  deckCount: number;
  discardCount: number;
  players: Record<string, DiSanVietPublicPlayerState>;
  artistOwners: Record<DiSanVietArtistId, string | null>;
  totalsByPlayerId: Record<string, DiSanVietPlayerTotals>;
  pendingOffer: DiSanVietPublicPendingOffer | null;
  lastRoundSummary: DiSanVietRoundSummary | null;
  winnerId?: string;
  winnerReason?: 'artists' | 'appeal' | 'appeal-over-artists' | 'tiebreak';
}
