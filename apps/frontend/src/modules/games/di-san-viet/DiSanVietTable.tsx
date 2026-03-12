'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { RoomPlayer, RoomStatus } from '@board-kit/shared';
import {
  DI_SAN_VIET_ARTISTS,
  DI_SAN_VIET_CARD_BACK_IMAGE,
  DI_SAN_VIET_WIN_APPEAL_POINTS,
  DI_SAN_VIET_WIN_ARTIST_COUNT,
  type DiSanVietAction,
  type DiSanVietActionId,
  type DiSanVietArtistId,
  type DiSanVietCardInstance,
  type DiSanVietPublicState
} from '@board-kit/game-di-san-viet';

interface DiSanVietTableProps {
  roomId: string;
  roomStatus: RoomStatus;
  state: DiSanVietPublicState;
  players: RoomPlayer[];
  onCopyRoomLink?: () => void;
  onLeaveRoom?: () => void;
  onAction: (action: DiSanVietAction) => void;
}

interface RenderCardProps {
  card: DiSanVietCardInstance;
  isSelectable: boolean;
  isSelected: boolean;
  onToggle: (cardId: string) => void;
}

interface DrawCardAnimation {
  id: string;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
}

function getItemMeta(itemType: DiSanVietCardInstance['itemType']) {
  return DI_SAN_VIET_ARTISTS.find((artist) => artist.itemType === itemType) ?? null;
}

const ARTIST_ID_BY_ITEM_TYPE = DI_SAN_VIET_ARTISTS.reduce<Record<string, DiSanVietArtistId>>((accumulator, artist) => {
  accumulator[artist.itemType] = artist.id;
  return accumulator;
}, {});

function calcFanTransform(
  index: number,
  total: number,
  options?: { spread?: number; rotateMax?: number; dropMax?: number }
): { x: number; y: number; rotate: number } {
  if (total <= 1) {
    return { x: 0, y: 0, rotate: 0 };
  }

  const spread = options?.spread ?? 52;
  const rotateMax = options?.rotateMax ?? 13;
  const dropMax = options?.dropMax ?? 12;
  const progress = index / (total - 1);
  const centered = progress * 2 - 1;

  return {
    x: centered * spread,
    y: Math.abs(centered) * dropMax,
    rotate: centered * rotateMax
  };
}

function BoardCard({ card, isSelectable, isSelected, onToggle }: RenderCardProps) {
  const meta = getItemMeta(card.itemType);
  if (!meta) {
    return null;
  }

  return (
    <motion.button
      type="button"
      layout
      whileHover={isSelectable ? { y: -8, rotate: 0 } : undefined}
      whileTap={isSelectable ? { scale: 0.96 } : undefined}
      onClick={() => onToggle(card.id)}
      disabled={!isSelectable}
      className={`relative h-[182px] w-[122px] overflow-hidden rounded-xl border p-1 text-left transition ${isSelected
          ? 'border-amber-300 bg-amber-100 shadow-[0_16px_28px_rgba(217,119,6,0.35)]'
          : isSelectable
            ? 'border-amber-100/70 bg-white shadow-[0_12px_20px_rgba(15,23,42,0.24)] hover:border-amber-300'
            : 'border-slate-500/45 bg-slate-900/20 shadow-[0_10px_16px_rgba(2,6,23,0.35)]'
        }`}
    >
      <img src={meta.itemImage} alt={meta.itemName} className="h-full w-full rounded-lg object-contain" />
    </motion.button>
  );
}

export function DiSanVietTable({
  roomId,
  roomStatus,
  state,
  players,
  onCopyRoomLink,
  onLeaveRoom,
  onAction
}: DiSanVietTableProps) {
  const [activeActionId, setActiveActionId] = useState<DiSanVietActionId | null>(null);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [viewportHeight, setViewportHeight] = useState(980);
  const [viewportWidth, setViewportWidth] = useState(1680);
  const [setupSequence, setSetupSequence] = useState(() => state.round);
  const [drawAnimations, setDrawAnimations] = useState<DrawCardAnimation[]>([]);
  const [discardAnimations, setDiscardAnimations] = useState<DrawCardAnimation[]>([]);
  const containerRef = useRef<HTMLElement | null>(null);
  const deckAnchorRef = useRef<HTMLSpanElement | null>(null);
  const discardAnchorRef = useRef<HTMLSpanElement | null>(null);
  const opponentHandAnchorRef = useRef<HTMLDivElement | null>(null);
  const myHandAnchorRef = useRef<HTMLDivElement | null>(null);
  const previousStateRef = useRef<DiSanVietPublicState | null>(null);
  const drawTimeoutIdsRef = useRef<number[]>([]);
  const discardTimeoutIdsRef = useRef<number[]>([]);

  const playerById = useMemo(
    () =>
      players.reduce<Record<string, RoomPlayer>>((accumulator, player) => {
        accumulator[player.playerId] = player;
        return accumulator;
      }, {}),
    [players]
  );

  const meId = state.viewerId;
  const opponentId = state.playerOrder.find((playerId) => playerId !== meId) ?? state.playerOrder[0];
  const me = state.players[meId];
  const opponent = state.players[opponentId];
  const myHand = me?.hand ?? [];
  const myUsedActionIds = new Set(me?.usedActionIds ?? []);
  const opponentUsedActionIds = new Set(opponent?.usedActionIds ?? []);
  const activeAction = state.actionSet.actions.find((action) => action.id === activeActionId) ?? null;
  const isMyMainTurn = !state.pendingOffer && state.currentPlayerId === meId && state.status === 'playing';
  const canInteractWithHand = Boolean(isMyMainTurn && activeAction && !myUsedActionIds.has(activeAction.id));
  const canSubmitMainAction = Boolean(
    canInteractWithHand &&
    activeAction &&
    selectedCardIds.length === activeAction.cardCount &&
    selectedCardIds.every((cardId) => myHand.some((card) => card.id === cardId))
  );
  const pendingOffer = state.pendingOffer;
  const canResolvePending = Boolean(
    state.status === 'playing' && pendingOffer && pendingOffer.chooserPlayerId === meId && state.currentPlayerId === meId
  );

  const myTotals = state.totalsByPlayerId[meId] ?? { artistCount: 0, appealPoints: 0 };
  const opponentTotals = state.totalsByPlayerId[opponentId] ?? { artistCount: 0, appealPoints: 0 };
  const winnerName = state.winnerId ? playerById[state.winnerId]?.displayName ?? state.winnerId : null;
  const boardScale = useMemo(() => {
    // Keep board inside viewport vertically; never upscale over native size.
    const availableHeight = viewportHeight - 12;
    return Math.max(0.52, Math.min(1, availableHeight / 930));
  }, [viewportHeight]);
  const isRoundOpening =
    state.status === 'playing' &&
    (me?.usedActionIds.length ?? 0) === 0 &&
    (opponent?.usedActionIds.length ?? 0) === 0 &&
    state.turnIndex <= 2;
  const shouldUseHorizontalHandLayout = viewportWidth < 1260 || boardScale < 0.9 || myHand.length >= 8;
  const myPublicCardsByArtistId = useMemo(() => {
    const grouped = DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, DiSanVietCardInstance[]>>((accumulator, artist) => {
      accumulator[artist.id] = [];
      return accumulator;
    }, {} as Record<DiSanVietArtistId, DiSanVietCardInstance[]>);

    for (const card of me?.publicCollected ?? []) {
      const artistId = ARTIST_ID_BY_ITEM_TYPE[card.itemType] as DiSanVietArtistId;
      if (artistId) {
        grouped[artistId].push(card);
      }
    }

    return grouped;
  }, [me?.publicCollected]);
  const opponentPublicCardsByArtistId = useMemo(() => {
    const grouped = DI_SAN_VIET_ARTISTS.reduce<Record<DiSanVietArtistId, DiSanVietCardInstance[]>>((accumulator, artist) => {
      accumulator[artist.id] = [];
      return accumulator;
    }, {} as Record<DiSanVietArtistId, DiSanVietCardInstance[]>);

    for (const card of opponent?.publicCollected ?? []) {
      const artistId = ARTIST_ID_BY_ITEM_TYPE[card.itemType] as DiSanVietArtistId;
      if (artistId) {
        grouped[artistId].push(card);
      }
    }

    return grouped;
  }, [opponent?.publicCollected]);

  useEffect(() => {
    setSelectedCardIds((current) => current.filter((cardId) => myHand.some((card) => card.id === cardId)));
  }, [myHand]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const updateViewportSize = () => {
      setViewportHeight(window.innerHeight);
      setViewportWidth(window.innerWidth);
    };

    updateViewportSize();
    window.addEventListener('resize', updateViewportSize);
    return () => {
      window.removeEventListener('resize', updateViewportSize);
    };
  }, []);

  useEffect(() => {
    setSetupSequence(state.round);
  }, [state.round]);

  useEffect(() => {
    return () => {
      drawTimeoutIdsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      drawTimeoutIdsRef.current = [];
      discardTimeoutIdsRef.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      discardTimeoutIdsRef.current = [];
    };
  }, []);

  useEffect(() => {
    const previousState = previousStateRef.current;
    if (!previousState) {
      previousStateRef.current = state;
      return;
    }

    const containerRect = containerRef.current?.getBoundingClientRect();
    const deckRect = deckAnchorRef.current?.getBoundingClientRect();
    const discardRect = discardAnchorRef.current?.getBoundingClientRect();
    const opponentAnchorRect = opponentHandAnchorRef.current?.getBoundingClientRect();
    const myAnchorRect = myHandAnchorRef.current?.getBoundingClientRect();
    const deckDropped = previousState.deckCount > state.deckCount;
    if (deckDropped && containerRect && deckRect && opponentAnchorRect && myAnchorRect) {
      const myHandCountBefore = previousState.players[meId]?.handCount ?? 0;
      const myHandCountNow = state.players[meId]?.handCount ?? 0;
      const opponentHandCountBefore = previousState.players[opponentId]?.handCount ?? 0;
      const opponentHandCountNow = state.players[opponentId]?.handCount ?? 0;

      const targetIsMe =
        myHandCountNow > myHandCountBefore
          ? true
          : opponentHandCountNow > opponentHandCountBefore
            ? false
            : state.currentPlayerId === meId;

      const targetRect = targetIsMe ? myAnchorRect : opponentAnchorRect;
      const animationId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setDrawAnimations((current) => [
        ...current,
        {
          id: animationId,
          startX: deckRect.left - containerRect.left + deckRect.width / 2,
          startY: deckRect.top - containerRect.top + deckRect.height / 2,
          endX: targetRect.left - containerRect.left + targetRect.width / 2,
          endY: targetRect.top - containerRect.top + targetRect.height / 2
        }
      ]);

      const timeoutId = window.setTimeout(() => {
        setDrawAnimations((current) => current.filter((animation) => animation.id !== animationId));
        drawTimeoutIdsRef.current = drawTimeoutIdsRef.current.filter((currentId) => currentId !== timeoutId);
      }, 620);
      drawTimeoutIdsRef.current.push(timeoutId);
    }

    const discardAdded = state.discardCount > previousState.discardCount;
    if (discardAdded && containerRect && discardRect && opponentAnchorRect && myAnchorRect) {
      const discardedCount = Math.min(4, state.discardCount - previousState.discardCount);
      const actorPlayerId = previousState.currentPlayerId;
      const sourceRect = actorPlayerId === meId ? myAnchorRect : opponentAnchorRect;

      for (let index = 0; index < discardedCount; index += 1) {
        const animationId = `${Date.now()}-discard-${index}-${Math.random().toString(36).slice(2, 7)}`;
        setDiscardAnimations((current) => [
          ...current,
          {
            id: animationId,
            startX: sourceRect.left - containerRect.left + sourceRect.width / 2 + index * 12,
            startY: sourceRect.top - containerRect.top + sourceRect.height / 2 - index * 8,
            endX: discardRect.left - containerRect.left + discardRect.width / 2,
            endY: discardRect.top - containerRect.top + discardRect.height / 2
          }
        ]);

        const timeoutId = window.setTimeout(() => {
          setDiscardAnimations((current) => current.filter((animation) => animation.id !== animationId));
          discardTimeoutIdsRef.current = discardTimeoutIdsRef.current.filter((currentId) => currentId !== timeoutId);
        }, 760 + index * 42);
        discardTimeoutIdsRef.current.push(timeoutId);
      }
    }

    previousStateRef.current = state;
  }, [meId, opponentId, state]);

  useEffect(() => {
    if (!activeActionId || !activeAction) {
      return;
    }

    if (myUsedActionIds.has(activeActionId)) {
      setActiveActionId(null);
      setSelectedCardIds([]);
      return;
    }

    if (selectedCardIds.length > activeAction.cardCount) {
      setSelectedCardIds((current) => current.slice(0, activeAction.cardCount));
    }
  }, [activeAction, activeActionId, myUsedActionIds, selectedCardIds.length]);

  const toggleCardSelection = (cardId: string): void => {
    if (!canInteractWithHand || !activeAction) {
      return;
    }

    setSelectedCardIds((current) => {
      if (current.includes(cardId)) {
        return current.filter((currentId) => currentId !== cardId);
      }

      if (current.length >= activeAction.cardCount) {
        return current;
      }

      return [...current, cardId];
    });
  };

  const selectAction = (actionId: DiSanVietActionId): void => {
    if (!isMyMainTurn || myUsedActionIds.has(actionId)) {
      return;
    }

    setActiveActionId((current) => {
      if (current === actionId) {
        setSelectedCardIds([]);
        return null;
      }

      setSelectedCardIds([]);
      return actionId;
    });
  };

  const submitMainAction = (): void => {
    if (!canSubmitMainAction || !activeAction) {
      return;
    }

    const selected = [...selectedCardIds];

    if (activeAction.id === 'secret') {
      onAction({ type: 'PLAY_SECRET', payload: { cardId: selected[0] } });
    }

    if (activeAction.id === 'discard') {
      onAction({ type: 'PLAY_DISCARD', payload: { cardIds: [selected[0], selected[1]] } });
    }

    if (activeAction.id === 'gift') {
      onAction({ type: 'PLAY_GIFT', payload: { cardIds: [selected[0], selected[1], selected[2]] } });
    }

    if (activeAction.id === 'competition') {
      onAction({
        type: 'PLAY_COMPETITION',
        payload: { pairA: [selected[0], selected[1]], pairB: [selected[2], selected[3]] }
      });
    }

    setSelectedCardIds([]);
    setActiveActionId(null);
  };

  const opponentHandCount = opponent?.handCount ?? 0;
  const opponentFanSpread = useMemo(() => {
    const fullSpread = ((Math.max(1, opponentHandCount) - 1) * 72) / 2;
    const preferredSpread = fullSpread * 0.9;
    const viewportCap = viewportWidth >= 1700 ? 210 : viewportWidth >= 1450 ? 188 : 166;
    return Math.max(78, Math.min(viewportCap, preferredSpread));
  }, [opponentHandCount, viewportWidth]);
  const myFanSpread = useMemo(() => {
    if (shouldUseHorizontalHandLayout) {
      return 0;
    }

    const fullSpread = ((Math.max(1, myHand.length) - 1) * 122) / 2;
    const preferredSpread = fullSpread * 0.9;
    const viewportCap = viewportWidth >= 1700 ? 390 : viewportWidth >= 1450 ? 345 : 300;
    return Math.max(130, Math.min(viewportCap, preferredSpread));
  }, [myHand.length, shouldUseHorizontalHandLayout, viewportWidth]);
  const artistRevealDelayBase = isRoundOpening ? 0.04 : 0;
  const opponentDealDelayBase = isRoundOpening ? 0.72 : 0;
  const myDealDelayBase = isRoundOpening ? 0.78 : 0;

  return (
    <section
      ref={containerRef}
      className="relative h-full w-full overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0f172a] shadow-[0_26px_55px_rgba(2,6,23,0.52)]"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(251,191,36,0.14),transparent_36%),radial-gradient(circle_at_85%_18%,rgba(56,189,248,0.14),transparent_35%),linear-gradient(160deg,#0b1223,#101b33_42%,#16223d)]" />
      <div className="pointer-events-none absolute inset-0 opacity-30 [background:linear-gradient(90deg,transparent_0,transparent_48%,rgba(255,255,255,0.05)_50%,transparent_52%,transparent_100%)] [background-size:24px_24px]" />

      <div className="relative flex h-full justify-center p-2.5 md:p-3.5">
        <div
          style={{ transform: `scale(${boardScale})`, transformOrigin: 'top center' }}
          className="h-full w-full"
        >
          <div
            className={`grid h-full gap-3 transition-[filter,opacity] duration-200 xl:grid-cols-[minmax(0,1fr)_360px] ${pendingOffer ? 'pointer-events-none blur-[2px] saturate-75' : ''
              }`}
          >
            <div className="grid min-h-0 grid-rows-[188px_auto_318px] gap-2 rounded-2xl bg-slate-950/16 px-2 py-2 md:px-3 md:py-2.5">
              <section className="relative min-h-0 rounded-xl px-1 py-1">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-slate-300">Đối thủ</p>
                    <p className="text-lg font-semibold text-white">{playerById[opponentId]?.displayName ?? opponentId}</p>
                  </div>
                  <div className="text-right text-sm text-slate-200">
                    <p>Nghệ nhân {opponentTotals.artistCount}/{DI_SAN_VIET_WIN_ARTIST_COUNT}</p>
                    <p>Điểm {opponentTotals.appealPoints}/{DI_SAN_VIET_WIN_APPEAL_POINTS}</p>
                    <p>Bí mật: {opponent?.secretCardCount ?? 0}</p>
                  </div>
                </div>

                <div className="mt-1 relative flex h-[132px] items-end justify-center overflow-visible">
                  <div className="absolute bottom-1 left-1 flex flex-col items-center gap-1">
                    <span ref={discardAnchorRef} className="relative block h-[102px] w-[72px]">
                      {[0, 1, 2].map((layer) => (
                        <img
                          key={`discard-layer-${layer}`}
                          src={DI_SAN_VIET_CARD_BACK_IMAGE}
                          alt="Discard pile"
                          className="absolute h-[102px] w-[72px] rounded-lg border border-slate-500/45 object-contain grayscale brightness-50 saturate-0"
                          style={{
                            top: layer * 2,
                            left: layer * -1.5,
                            rotate: `${-4 + layer * 2}deg`,
                            opacity: 0.82 - layer * 0.09
                          }}
                        />
                      ))}
                      <span className="absolute inset-0 rounded-lg bg-slate-950/28" />
                      <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300/35 bg-slate-950/85 text-[10px] font-bold text-slate-200">
                        X
                      </span>
                    </span>
                    <span className="rounded-md bg-slate-950/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-200">
                      Bỏ {state.discardCount}
                    </span>
                  </div>

                  <div className="absolute bottom-1 right-1 flex flex-col items-center gap-1">
                    <span ref={deckAnchorRef} className="relative block h-[102px] w-[72px]">
                      {[0, 1, 2].map((layer) => (
                        <img
                          key={`deck-layer-${layer}`}
                          src={DI_SAN_VIET_CARD_BACK_IMAGE}
                          alt="Deck pile"
                          className="absolute h-[102px] w-[72px] rounded-lg border border-amber-100/35 object-contain"
                          style={{
                            top: layer * 2,
                            left: layer * -1.5,
                            rotate: `${-3 + layer * 1.5}deg`,
                            opacity: 0.92 - layer * 0.08
                          }}
                        />
                      ))}
                      <span className="absolute inset-0 rounded-lg ring-1 ring-amber-200/35" />
                    </span>
                    <span className="rounded-md bg-slate-950/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-amber-100">
                      Deck {state.deckCount}
                    </span>
                  </div>

                  <div className="relative h-[120px] w-full max-w-[420px] overflow-visible">
                    <div
                      ref={opponentHandAnchorRef}
                      className="pointer-events-none absolute left-1/2 top-[58%] h-1 w-1 -translate-x-1/2 -translate-y-1/2"
                    />
                    {Array.from({ length: opponentHandCount }).map((_, index, collection) => {
                      const fan = calcFanTransform(index, collection.length, {
                        spread: opponentFanSpread,
                        rotateMax: 12,
                        dropMax: 8
                      });
                      const setupDelay = isRoundOpening ? opponentDealDelayBase + index * 0.056 : 0;

                      return (
                        <motion.img
                          key={`opponent-hand-${setupSequence}-${index}`}
                          src={DI_SAN_VIET_CARD_BACK_IMAGE}
                          alt="Card back"
                          initial={
                            isRoundOpening
                              ? { x: 0, y: -86, rotate: 0, opacity: 0 }
                              : { x: fan.x, y: fan.y, rotate: fan.rotate, opacity: 1 }
                          }
                          animate={{ x: fan.x, y: fan.y, rotate: fan.rotate, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 280, damping: 25, delay: setupDelay }}
                          className="absolute left-1/2 top-1 h-[102px] w-[72px] -translate-x-1/2 rounded-lg border border-slate-500/50 object-contain shadow-[0_10px_18px_rgba(2,6,23,0.45)]"
                          style={{ zIndex: index + 1 }}
                        />
                      );
                    })}
                  </div>
                </div>

              </section>

              <section className="pt-1">
                <div className="overflow-x-auto pb-1">
                  <div className="mx-auto flex w-max min-w-full justify-center gap-2 px-2">
                    {DI_SAN_VIET_ARTISTS.map((artist, index) => {
                      const owner = state.artistOwners[artist.id];
                      const isMine = owner === meId;
                      const isOpponent = owner === opponentId;
                      const statusLabel = isMine ? 'THẮNG' : isOpponent ? 'THUA' : null;
                      const opponentPublicCards = opponentPublicCardsByArtistId[artist.id] ?? [];
                      const myPublicCards = myPublicCardsByArtistId[artist.id] ?? [];

                      return (
                        <motion.article
                          key={`${artist.id}-${setupSequence}`}
                          initial={
                            isRoundOpening
                              ? { opacity: 0, y: 26, x: (3 - index) * 34, scale: 0.78 }
                              : { opacity: 1, y: isMine ? 10 : isOpponent ? -10 : 0, x: 0, scale: isMine ? 1.04 : 1 }
                          }
                          animate={{
                            x: 0,
                            y: isMine ? 30 : isOpponent ? -30 : 0,
                            scale: isMine ? 1.07 : isOpponent ? 0.94 : 1,
                            opacity: isOpponent ? 0.9 : 1
                          }}
                          transition={{
                            type: 'spring',
                            stiffness: 290,
                            damping: 24,
                            delay: artistRevealDelayBase + index * 0.082
                          }}
                          className="relative w-[180px] min-w-[180px] p-2"
                        >
                          {statusLabel && (
                            <span
                              className={`absolute left-2 top-2 z-30 rounded-full px-2 py-0.5 text-[10px] font-extrabold tracking-[0.08em] ${isMine ? 'bg-amber-300 text-slate-900' : 'bg-slate-900/82 text-slate-200'
                                }`}
                            >
                              {statusLabel}
                            </span>
                          )}

                          <div className="relative z-20 flex min-h-[44px] items-end justify-center">
                            {opponentPublicCards.map((card, cardIndex) => {
                              const meta = getItemMeta(card.itemType);
                              if (!meta) {
                                return null;
                              }

                              return (
                                <motion.img
                                  key={`opp-${artist.id}-${card.id}`}
                                  src={meta.itemImage}
                                  alt={meta.itemName}
                                  initial={{ opacity: 0, y: -14, scale: 0.82 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  transition={{ type: 'spring', stiffness: 300, damping: 24, delay: cardIndex * 0.04 }}
                                  className="h-12 w-9 rounded object-contain shadow-[0_8px_14px_rgba(2,6,23,0.45)]"
                                  style={{ marginLeft: cardIndex === 0 ? 0 : -10, zIndex: 20 + cardIndex }}
                                />
                              );
                            })}
                          </div>
                          <div className="relative z-20 h-[274px]">
                            {isMine && (
                              <>
                                <span className="pointer-events-none absolute -inset-2 rounded-[20px] bg-[radial-gradient(circle_at_50%_12%,rgba(254,240,138,0.62),rgba(250,204,21,0.25)_52%,transparent_78%)] blur-[4px]" />
                                <span className="pointer-events-none absolute -inset-[1px] rounded-[16px] border border-amber-200/90 shadow-[0_0_34px_rgba(251,191,36,0.6),inset_0_0_18px_rgba(251,191,36,0.24)]" />
                              </>
                            )}
                            <img
                              src={artist.artistImage}
                              alt={artist.name}
                              className="h-full w-full rounded-[9px] object-contain"
                              onError={(event) => {
                                event.currentTarget.onerror = null;
                                event.currentTarget.src = DI_SAN_VIET_CARD_BACK_IMAGE;
                              }}
                              style={isOpponent ? { filter: 'saturate(0.2) brightness(0.48) contrast(0.9)' } : undefined}
                            />
                            {isMine && (
                              <span className="pointer-events-none absolute inset-0 rounded-[9px] bg-[linear-gradient(180deg,rgba(253,224,71,0.26)_0%,rgba(253,224,71,0.05)_35%,rgba(255,255,255,0)_100%)]" />
                            )}
                          </div>
                          <div className="relative z-20 mt-1 flex min-h-[44px] items-start justify-center">
                            {myPublicCards.map((card, cardIndex) => {
                              const meta = getItemMeta(card.itemType);
                              if (!meta) {
                                return null;
                              }

                              return (
                                <motion.img
                                  key={`me-${artist.id}-${card.id}`}
                                  src={meta.itemImage}
                                  alt={meta.itemName}
                                  initial={{ opacity: 0, y: 14, scale: 0.82 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  transition={{ type: 'spring', stiffness: 300, damping: 24, delay: cardIndex * 0.04 }}
                                  className="h-12 w-9 rounded object-contain shadow-[0_8px_14px_rgba(2,6,23,0.45)]"
                                  style={{ marginLeft: cardIndex === 0 ? 0 : -10, zIndex: 20 + cardIndex }}
                                />
                              );
                            })}
                          </div>
                        </motion.article>
                      );
                    })}
                  </div>
                </div>
              </section>

              <section className="relative min-h-0 overflow-visible rounded-xl px-1 py-1">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.16em] text-amber-200/85">Bạn</p>
                    <p className="text-lg font-semibold text-white">{playerById[meId]?.displayName ?? meId}</p>
                  </div>
                  <div className="text-right text-sm text-amber-100">
                    <p>Nghệ nhân {myTotals.artistCount}/{DI_SAN_VIET_WIN_ARTIST_COUNT}</p>
                    <p>Điểm {myTotals.appealPoints}/{DI_SAN_VIET_WIN_APPEAL_POINTS}</p>
                    <p>Bí mật: {me?.secretCardCount ?? 0}</p>
                  </div>
                </div>

                <div className={`relative mt-2 flex ${shouldUseHorizontalHandLayout ? 'h-[272px] items-end pb-2' : 'h-[254px] items-end justify-center pb-2'}`}>
                  <div
                    ref={myHandAnchorRef}
                    className={`pointer-events-none absolute left-1/2 h-1 w-1 -translate-x-1/2 ${shouldUseHorizontalHandLayout ? 'bottom-18' : 'top-16'}`}
                  />
                  {shouldUseHorizontalHandLayout ? (
                    <div className="w-full overflow-x-auto pb-2">
                      <div className="mx-auto flex w-max items-end gap-2 px-2">
                        {myHand.map((card, index) => {
                          const isSelected = selectedCardIds.includes(card.id);
                          const setupDelay = isRoundOpening ? myDealDelayBase + index * 0.056 : 0;

                          return (
                            <motion.div
                              key={card.id}
                              initial={isRoundOpening ? { y: -108, rotate: 0, opacity: 0 } : false}
                              animate={{ y: isSelected ? -16 : 0, rotate: isSelected ? -1.6 : 0, opacity: 1 }}
                              transition={{ type: 'spring', stiffness: 320, damping: 24, delay: setupDelay }}
                              className="relative shrink-0"
                              style={{ zIndex: isSelected ? 120 + index : 30 + index }}
                            >
                              <BoardCard
                                card={card}
                                isSelectable={canInteractWithHand}
                                isSelected={isSelected}
                                onToggle={toggleCardSelection}
                              />
                            </motion.div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="relative h-[238px] w-full max-w-[1060px]">
                      {myHand.map((card, index, collection) => {
                        const fan = calcFanTransform(index, collection.length, {
                          spread: myFanSpread,
                          rotateMax: 9,
                          dropMax: 10
                        });
                        const isSelected = selectedCardIds.includes(card.id);
                        const setupDelay = isRoundOpening ? myDealDelayBase + index * 0.056 : 0;

                        return (
                          <motion.div
                            key={card.id}
                            initial={isRoundOpening ? { x: 0, y: -112, rotate: 0, opacity: 0 } : false}
                            animate={{ x: fan.x, y: isSelected ? fan.y - 22 : fan.y, rotate: fan.rotate, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 320, damping: 24, delay: setupDelay }}
                            className="absolute left-1/2 top-0 -translate-x-1/2"
                            style={{ zIndex: isSelected ? 120 + index : 40 + index }}
                          >
                            <BoardCard
                              card={card}
                              isSelectable={canInteractWithHand}
                              isSelected={isSelected}
                              onToggle={toggleCardSelection}
                            />
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            </div>

            <aside className="flex min-h-0 flex-col gap-3">
              <section className="rounded-2xl bg-slate-950/42 p-3 backdrop-blur-md">
                <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-200/80">Di Sản Việt • Heritage Duel</p>
                <h2 className="mt-1 text-xl font-extrabold text-white">Bàn chơi #{roomId}</h2>
                <p className="mt-1 text-sm text-slate-200">Trạng thái: {roomStatus}</p>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    className="rounded-lg bg-slate-900/70 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
                    onClick={() => onCopyRoomLink?.()}
                  >
                    Copy link phòng
                  </button>
                  <button
                    type="button"
                    className="rounded-lg bg-slate-900/70 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
                    onClick={() => onLeaveRoom?.()}
                  >
                    Rời phòng
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <div className="rounded-lg bg-slate-900/65 px-2.5 py-1.5 text-cyan-100">Vòng {state.round}</div>
                  <div className="rounded-lg bg-slate-900/65 px-2.5 py-1.5 text-cyan-100">Lượt {state.turnIndex}</div>
                  <div className="rounded-lg bg-slate-900/65 px-2.5 py-1.5 text-cyan-100">
                    Người đi: {playerById[state.currentPlayerId]?.displayName ?? state.currentPlayerId}
                  </div>
                </div>

                {state.status === 'finished' && winnerName && (
                  <motion.p
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="mt-3 rounded-xl bg-amber-400/15 px-3 py-2 text-sm font-semibold text-amber-100"
                  >
                    {winnerName} chiến thắng ({state.winnerReason ?? 'đủ điều kiện'}).
                  </motion.p>
                )}
              </section>

              <section className="flex min-h-0 flex-1 flex-col rounded-2xl bg-slate-950/42 p-3 backdrop-blur-md">
                <div>
                  <p className="text-xs uppercase tracking-[0.16em] text-cyan-200/80">Bộ hành động</p>
                  <p className="text-sm font-semibold text-white">{state.actionSet.name}</p>
                </div>

                <div className="mt-2 grid min-h-0 flex-1 gap-2 overflow-y-auto pr-1">
                  {state.actionSet.actions.map((action, index) => {
                    const isUsed = myUsedActionIds.has(action.id);
                    const isSelected = activeActionId === action.id;
                    const opponentUsed = opponentUsedActionIds.has(action.id);

                    return (
                      <motion.button
                        key={action.id}
                        type="button"
                        initial={{ opacity: 0, x: 16 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: index * 0.06 }}
                        className={`rounded-xl px-3 py-2 text-left transition ${isUsed
                            ? 'bg-slate-800/55 text-slate-300'
                            : isSelected
                              ? 'bg-amber-300/20 text-amber-100'
                              : 'bg-slate-900/45 text-slate-100 hover:bg-slate-900/70'
                          }`}
                        onClick={() => selectAction(action.id)}
                        disabled={!isMyMainTurn || isUsed}
                      >
                        <p className="text-sm font-semibold">{action.name}</p>
                        <p className="mt-1 text-xs text-slate-200/85">{action.shortDescription}</p>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-300">
                          <span>{action.cardCount} lá</span>
                          <span>{opponentUsed ? 'Đối thủ: đã dùng' : 'Đối thủ: chưa dùng'}</span>
                        </div>
                      </motion.button>
                    );
                  })}
                </div>

                <div className="mt-3 space-y-2">
                  <button
                    type="button"
                    className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-2 text-sm font-semibold text-white shadow-[0_12px_20px_rgba(251,146,60,0.35)] disabled:cursor-not-allowed disabled:opacity-45"
                    onClick={submitMainAction}
                    disabled={!canSubmitMainAction}
                  >
                    Thực hiện hành động
                  </button>

                  {activeAction && (
                    <p className="rounded-lg bg-amber-200/10 px-2 py-1 text-xs text-amber-100">
                      Đang chọn {selectedCardIds.length}/{activeAction.cardCount} lá cho "{activeAction.name}".
                    </p>
                  )}

                  {!isMyMainTurn && !pendingOffer && state.status === 'playing' && (
                    <p className="rounded-lg bg-slate-900/45 px-2 py-1 text-xs text-slate-300">Đang chờ đối thủ hoàn tất lượt.</p>
                  )}
                </div>

              </section>
            </aside>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {drawAnimations.map((animation) => (
          <motion.img
            key={animation.id}
            src={DI_SAN_VIET_CARD_BACK_IMAGE}
            alt="Draw card"
            initial={{
              left: animation.startX - 44,
              top: animation.startY - 62,
              rotate: -7,
              opacity: 0.94,
              scale: 0.92
            }}
            animate={{
              left: animation.endX - 44,
              top: animation.endY - 62,
              rotate: 5,
              opacity: 1,
              scale: 1
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.56, ease: [0.2, 0.88, 0.22, 1] }}
            className="pointer-events-none absolute z-30 h-[124px] w-[88px] rounded-lg border border-slate-500/55 object-contain shadow-[0_12px_22px_rgba(2,6,23,0.48)]"
          />
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {discardAnimations.map((animation) => (
          <motion.img
            key={animation.id}
            src={DI_SAN_VIET_CARD_BACK_IMAGE}
            alt="Discard card"
            initial={{
              left: animation.startX - 44,
              top: animation.startY - 62,
              rotate: -5,
              opacity: 0.96,
              scale: 1
            }}
            animate={{
              left: animation.endX - 44,
              top: animation.endY - 62,
              rotate: 10,
              opacity: 0.92,
              scale: 0.88
            }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.62, ease: [0.2, 0.88, 0.22, 1] }}
            className="pointer-events-none absolute z-30 h-[124px] w-[88px] rounded-lg border border-slate-500/55 object-contain shadow-[0_12px_22px_rgba(2,6,23,0.48)]"
          />
        ))}
      </AnimatePresence>

      <AnimatePresence>
        {pendingOffer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/58 px-4 py-6 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.24 }}
              className="w-full max-w-4xl rounded-3xl border border-cyan-200/35 bg-[linear-gradient(150deg,rgba(8,47,73,0.88),rgba(15,23,42,0.9))] p-4 shadow-[0_32px_70px_rgba(2,6,23,0.6)]"
            >
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-200/90">
                {pendingOffer.kind === 'gift' ? 'Kính Lễ Tam Bảo' : 'Song Hỷ Lâm Môn'}
              </p>
              <p className="mt-1 text-sm text-cyan-100">
                Người chia: {playerById[pendingOffer.actorPlayerId]?.displayName ?? pendingOffer.actorPlayerId}
              </p>
              <p className="mt-1 text-sm font-semibold text-white">
                {canResolvePending ? 'Chọn phương án bạn muốn nhận.' : 'Đang chờ người chơi chọn...'}
              </p>

              {pendingOffer.kind === 'gift' && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
                  {pendingOffer.cards.map((card) => {
                    const meta = getItemMeta(card.itemType);
                    if (!meta) {
                      return null;
                    }

                    return (
                      <motion.button
                        key={card.id}
                        type="button"
                        whileHover={canResolvePending ? { y: -8, scale: 1.03 } : undefined}
                        whileTap={canResolvePending ? { scale: 0.97 } : undefined}
                        className={`rounded-xl border p-1 ${canResolvePending
                            ? 'border-cyan-200/60 bg-slate-950/45 hover:border-cyan-100'
                            : 'border-slate-500/40 bg-slate-900/40 opacity-80'
                          }`}
                        onClick={() => onAction({ type: 'RESOLVE_GIFT', payload: { cardId: card.id } })}
                        disabled={!canResolvePending}
                      >
                        <img src={meta.itemImage} alt={meta.itemName} className="h-56 w-40 rounded-lg object-contain" />
                      </motion.button>
                    );
                  })}
                </div>
              )}

              {pendingOffer.kind === 'competition' && (
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {[
                    { label: 'A' as const, cards: pendingOffer.pairA },
                    { label: 'B' as const, cards: pendingOffer.pairB }
                  ].map((pair) => (
                    <motion.button
                      key={`pending-pair-overlay-${pair.label}`}
                      type="button"
                      whileHover={canResolvePending ? { y: -6 } : undefined}
                      className={`rounded-2xl border p-3 text-left ${canResolvePending
                          ? 'border-cyan-200/60 bg-slate-950/45 hover:border-cyan-100'
                          : 'border-slate-500/40 bg-slate-900/40 opacity-80'
                        }`}
                      onClick={() => onAction({ type: 'RESOLVE_COMPETITION', payload: { pair: pair.label } })}
                      disabled={!canResolvePending}
                    >
                      <p className="text-sm font-semibold text-cyan-100">Cặp {pair.label}</p>
                      <div className="mt-2 flex items-center justify-center gap-2">
                        {pair.cards.map((card) => {
                          const meta = getItemMeta(card.itemType);
                          if (!meta) {
                            return null;
                          }

                          return (
                            <img
                              key={card.id}
                              src={meta.itemImage}
                              alt={meta.itemName}
                              className="h-52 w-36 rounded-lg object-contain"
                            />
                          );
                        })}
                      </div>
                    </motion.button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
