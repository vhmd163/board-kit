'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import type { RoomPlayer } from '@board-kit/shared';
import type { OAnQuanAction, OAnQuanPublicState } from '@board-kit/game-o-an-quan';
import { OAnQuanCell } from './components/OAnQuanCell';
import { buildSowReplaySteps, resolveCapturedCells } from './o-an-quan-animation';

interface OAnQuanTableProps {
  roomId: string;
  state: OAnQuanPublicState;
  players: RoomPlayer[];
  onAction: (action: OAnQuanAction) => void;
}

const SOW_STEP_MS = 520;
const FINALIZE_BUFFER_MS = 420;
const STONE_TRAVEL_COMMIT_MS = Math.max(220, SOW_STEP_MS - 70);
const EMPTY_IMPACT_TO_CAPTURE_MS = 460;
const CAPTURE_SEQUENCE_STEP_MS = 1180;
const CAPTURE_SEQUENCE_END_BUFFER_MS = 320;
const QUAN_CELL_WIDTH_CLASS =
  'w-[120px] min-w-[120px] max-w-[120px] md:w-[128px] md:min-w-[128px] md:max-w-[128px]';

interface StoneTrailAnimation {
  key: string;
  stoneSrc: string;
  x: number[];
  y: number[];
}

interface QuanCaptureAnimation {
  key: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  targetIndex: number;
}

interface DanCaptureAnimation {
  key: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

interface EmptyImpactAnimation {
  key: string;
  x: number;
  y: number;
}

const STONE_IMAGE_BY_KIND = {
  dan: '/assets/o-an-quan/stone-dan-fresh.svg',
  quan: '/assets/o-an-quan/stone-quan-fresh.svg'
} as const;

function createZeroStones(length: number): number[] {
  return Array.from({ length }, () => 0);
}

export function OAnQuanTable({ roomId, state, players, onAction }: OAnQuanTableProps) {
  const [selectedCellIndex, setSelectedCellIndex] = useState<number | null>(null);
  const [displayStones, setDisplayStones] = useState<number[]>(() => state.board.cells.map((cell) => cell.stones));
  const [freshStones, setFreshStones] = useState<number[]>(() => createZeroStones(state.board.cells.length));
  const [displayScores, setDisplayScores] = useState<Record<string, number>>(() => ({ ...state.scoring.byPlayerId }));
  const [quanCoreVisibleByIndex, setQuanCoreVisibleByIndex] = useState<Record<number, boolean>>(() => ({
    0: state.board.cells[0]?.hasQuanToken ?? false,
    6: state.board.cells[6]?.hasQuanToken ?? false
  }));
  const [capturedQuanIndices, setCapturedQuanIndices] = useState<number[]>([]);
  const [capturedDanIndices, setCapturedDanIndices] = useState<number[]>([]);
  const [quanCaptureAnimations, setQuanCaptureAnimations] = useState<QuanCaptureAnimation[]>([]);
  const [danCaptureAnimations, setDanCaptureAnimations] = useState<DanCaptureAnimation[]>([]);
  const [impactedEmptyIndices, setImpactedEmptyIndices] = useState<number[]>([]);
  const [emptyImpactAnimations, setEmptyImpactAnimations] = useState<EmptyImpactAnimation[]>([]);
  const [pickupCellIndex, setPickupCellIndex] = useState<number | null>(null);
  const [isReplayingMove, setIsReplayingMove] = useState(false);
  const [isResolvingCapture, setIsResolvingCapture] = useState(false);
  const [showEndgameBanner, setShowEndgameBanner] = useState(state.status === 'finished');
  const [stoneTrailAnimation, setStoneTrailAnimation] = useState<StoneTrailAnimation | null>(null);
  const [trailStep, setTrailStep] = useState(0);
  const [handStoneCount, setHandStoneCount] = useState<number | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const cellRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const scoreCardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const timeoutIdsRef = useRef<number[]>([]);
  const effectTimeoutIdsRef = useRef<number[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const previousStateRef = useRef<OAnQuanPublicState | null>(null);

  const clearReplayTimers = (): void => {
    timeoutIdsRef.current.forEach((timeoutId) => {
      window.clearTimeout(timeoutId);
    });
    timeoutIdsRef.current = [];
  };

  const clearEffectTimers = (): void => {
    effectTimeoutIdsRef.current.forEach((timeoutId) => {
      window.clearTimeout(timeoutId);
    });
    effectTimeoutIdsRef.current = [];
  };

  const getAudioContext = (): AudioContext | null => {
    if (typeof window === 'undefined') {
      return null;
    }

    const AudioContextCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      return null;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextCtor();
    }

    if (audioContextRef.current.state === 'suspended') {
      void audioContextRef.current.resume();
    }

    return audioContextRef.current;
  };

  const playTone = (params: {
    frequency: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    whenOffset?: number;
  }): void => {
    const audioContext = getAudioContext();
    if (!audioContext) {
      return;
    }

    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    const startAt = audioContext.currentTime + (params.whenOffset ?? 0);
    const duration = Math.max(0.03, params.duration);
    const endAt = startAt + duration;

    oscillator.type = params.type ?? 'triangle';
    oscillator.frequency.setValueAtTime(params.frequency, startAt);
    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.exponentialRampToValueAtTime(Math.max(0.001, params.gain), startAt + 0.01);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, endAt);

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.start(startAt);
    oscillator.stop(endAt + 0.02);
  };

  const playSowStoneSound = (): void => {
    playTone({ frequency: 720, duration: 0.06, gain: 0.04, type: 'triangle' });
  };

  const playImpactSound = (): void => {
    playTone({ frequency: 180, duration: 0.14, gain: 0.08, type: 'sine' });
  };

  const playCaptureSound = (): void => {
    playTone({ frequency: 640, duration: 0.11, gain: 0.06, type: 'square' });
    playTone({ frequency: 860, duration: 0.13, gain: 0.05, type: 'triangle', whenOffset: 0.04 });
  };

  const playGameEndSound = (): void => {
    playTone({ frequency: 392, duration: 0.22, gain: 0.07, type: 'triangle' });
    playTone({ frequency: 523, duration: 0.26, gain: 0.07, type: 'triangle', whenOffset: 0.12 });
    playTone({ frequency: 659, duration: 0.28, gain: 0.07, type: 'triangle', whenOffset: 0.24 });
  };

  const buildCaptureAnimations = (params: {
    capturedIndices: number[];
    playerId: string;
    turn: number;
  }): Array<{ key: string; fromX: number; fromY: number; toX: number; toY: number; cellIndex: number }> => {
    const { capturedIndices, playerId, turn } = params;
    const sectionRect = sectionRef.current?.getBoundingClientRect();
    const scoreCardRect = scoreCardRefs.current[playerId]?.getBoundingClientRect();
    if (!sectionRect || !scoreCardRect) {
      return [];
    }

    const destinationX = scoreCardRect.left - sectionRect.left + scoreCardRect.width / 2;
    const destinationY = scoreCardRect.top - sectionRect.top + scoreCardRect.height / 2;

    return capturedIndices
      .map((cellIndex, offsetIndex) => {
        const cellRect = cellRefs.current[cellIndex]?.getBoundingClientRect();
        if (!cellRect) {
          return null;
        }

        return {
          key: `${turn}-${cellIndex}-${playerId}-${offsetIndex}`,
          fromX: cellRect.left - sectionRect.left + cellRect.width / 2,
          fromY: cellRect.top - sectionRect.top + cellRect.height / 2,
          toX: destinationX + offsetIndex * 10,
          toY: destinationY,
          cellIndex
        };
      })
      .filter(
        (
          animation
        ): animation is {
          key: string;
          fromX: number;
          fromY: number;
          toX: number;
          toY: number;
          cellIndex: number;
        } => animation !== null
      );
  };

  const triggerQuanCaptureEffects = (params: {
    eatenQuanIndices: number[];
    playerId: string;
    turn: number;
  }): void => {
    const { eatenQuanIndices, playerId, turn } = params;
    if (eatenQuanIndices.length === 0) {
      return;
    }

    setCapturedQuanIndices(eatenQuanIndices);
    const clearCapturedPulseTimeoutId = window.setTimeout(() => {
      setCapturedQuanIndices((current) => current.filter((cellIndex) => !eatenQuanIndices.includes(cellIndex)));
    }, 1200);
    effectTimeoutIdsRef.current.push(clearCapturedPulseTimeoutId);
    const newCaptureAnimations = buildCaptureAnimations({
      capturedIndices: eatenQuanIndices,
      playerId,
      turn
    }).map(
      (animation) =>
        ({
          ...animation,
          targetIndex: animation.cellIndex
        }) satisfies QuanCaptureAnimation
    );

    if (newCaptureAnimations.length > 0) {
      setQuanCaptureAnimations((current) => [...current, ...newCaptureAnimations]);
      return;
    }

    setQuanCoreVisibleByIndex((current) => ({
      ...current,
      ...eatenQuanIndices.reduce<Record<number, boolean>>((result, cellIndex) => {
        result[cellIndex] = false;
        return result;
      }, {})
    }));
  };

  const triggerDanCaptureEffects = (params: {
    eatenDanIndices: number[];
    playerId: string;
    turn: number;
  }): void => {
    const { eatenDanIndices, playerId, turn } = params;
    if (eatenDanIndices.length === 0) {
      return;
    }

    setCapturedDanIndices(eatenDanIndices);
    const clearCapturedPulseTimeoutId = window.setTimeout(() => {
      setCapturedDanIndices((current) => current.filter((cellIndex) => !eatenDanIndices.includes(cellIndex)));
    }, 980);
    effectTimeoutIdsRef.current.push(clearCapturedPulseTimeoutId);

    const newCaptureAnimations = buildCaptureAnimations({
      capturedIndices: eatenDanIndices,
      playerId,
      turn
    }) satisfies DanCaptureAnimation[];

    if (newCaptureAnimations.length > 0) {
      setDanCaptureAnimations((current) => [...current, ...newCaptureAnimations]);
    }
  };

  const triggerEmptyImpactEffects = (params: { emptyIndex: number; playerId: string; turn: number; sequenceIndex: number }): void => {
    const { emptyIndex, playerId, turn, sequenceIndex } = params;
    setImpactedEmptyIndices([emptyIndex]);
    playImpactSound();

    const clearImpactTimeoutId = window.setTimeout(() => {
      setImpactedEmptyIndices((current) => current.filter((cellIndex) => cellIndex !== emptyIndex));
    }, EMPTY_IMPACT_TO_CAPTURE_MS + 120);
    effectTimeoutIdsRef.current.push(clearImpactTimeoutId);

    const sectionRect = sectionRef.current?.getBoundingClientRect();
    const cellRect = cellRefs.current[emptyIndex]?.getBoundingClientRect();
    if (!sectionRect || !cellRect) {
      return;
    }

    setEmptyImpactAnimations((current) => [
      ...current,
      {
        key: `impact-${turn}-${playerId}-${emptyIndex}-${sequenceIndex}`,
        x: cellRect.left - sectionRect.left + cellRect.width / 2,
        y: cellRect.top - sectionRect.top + cellRect.height / 2
      }
    ]);
  };

  const runCaptureSequenceEffects = (params: {
    captureSteps: Array<{ emptyIndex: number; targetIndex: number; capturedStones: number }>;
    playerId: string;
    turn: number;
    scoreByPlayerId: Record<string, number>;
  }): void => {
    const { captureSteps, playerId, turn, scoreByPlayerId } = params;
    if (captureSteps.length === 0) {
      setIsResolvingCapture(false);
      setDisplayScores({ ...scoreByPlayerId });
      return;
    }

    setIsResolvingCapture(true);
    captureSteps.forEach((captureStep, sequenceIndex) => {
      const sequenceBaseDelay = sequenceIndex * CAPTURE_SEQUENCE_STEP_MS;
      const impactTimeoutId = window.setTimeout(() => {
        triggerEmptyImpactEffects({
          emptyIndex: captureStep.emptyIndex,
          playerId,
          turn,
          sequenceIndex
        });
      }, sequenceBaseDelay);
      effectTimeoutIdsRef.current.push(impactTimeoutId);

      const captureTimeoutId = window.setTimeout(() => {
        if (captureStep.targetIndex === 0 || captureStep.targetIndex === 6) {
          playCaptureSound();
          triggerQuanCaptureEffects({
            eatenQuanIndices: [captureStep.targetIndex],
            playerId,
            turn
          });
          return;
        }

        playCaptureSound();
        triggerDanCaptureEffects({
          eatenDanIndices: [captureStep.targetIndex],
          playerId,
          turn
        });
      }, sequenceBaseDelay + EMPTY_IMPACT_TO_CAPTURE_MS);
      effectTimeoutIdsRef.current.push(captureTimeoutId);
    });

    const scoreCommitTimeoutId = window.setTimeout(() => {
      setDisplayScores({ ...scoreByPlayerId });
      setIsResolvingCapture(false);
      setImpactedEmptyIndices([]);
    }, captureSteps.length * CAPTURE_SEQUENCE_STEP_MS + CAPTURE_SEQUENCE_END_BUFFER_MS);
    effectTimeoutIdsRef.current.push(scoreCommitTimeoutId);
  };

  const nameById = useMemo(
    () =>
      players.reduce<Record<string, string>>((result, player) => {
        result[player.playerId] = player.displayName;
        return result;
      }, {}),
    [players]
  );

  const isViewerSeatZero = state.viewerSeat === 0;
  const topRow = isViewerSeatZero ? [11, 10, 9, 8, 7] : [5, 4, 3, 2, 1];
  const bottomRow = isViewerSeatZero ? [1, 2, 3, 4, 5] : [7, 8, 9, 10, 11];
  const leftQuanIndex = isViewerSeatZero ? 0 : 6;
  const rightQuanIndex = isViewerSeatZero ? 6 : 0;
  const ownedIndices = isViewerSeatZero ? [1, 2, 3, 4, 5] : [7, 8, 9, 10, 11];
  const isMyTurn = state.turnState.currentPlayerId === state.viewerId;

  useEffect(() => {
    return () => {
      clearReplayTimers();
      clearEffectTimers();
    };
  }, []);

  useEffect(() => {
    const previousState = previousStateRef.current;
    previousStateRef.current = state;
    const hasNewTurn = !!previousState && !!state.lastMove && state.turnState.turn > previousState.turnState.turn;
    const previousQuanTokenByIndex = previousState
      ? {
          0: previousState.board.cells[0]?.hasQuanToken ?? true,
          6: previousState.board.cells[6]?.hasQuanToken ?? true
        }
      : undefined;
    const capturedResult =
      hasNewTurn && state.lastMove && previousState
        ? resolveCapturedCells(
            previousState.board.cells.map((cell) => cell.stones),
            state.lastMove.cellIndex,
            state.lastMove.direction,
            { hasQuanTokenByIndex: previousQuanTokenByIndex }
          )
        : { capturedCellIndices: [], capturedStones: 0, captureSteps: [] };
    const shouldRunCaptureSequence = capturedResult.captureSteps.length > 0 && capturedResult.capturedStones > 0;
    const newlyCapturedQuanIndices = [0, 6].filter((cellIndex) => {
      const previousHasQuan = previousState?.board.cells[cellIndex]?.hasQuanToken ?? true;
      const currentHasQuan = state.board.cells[cellIndex]?.hasQuanToken ?? false;
      return previousHasQuan && !currentHasQuan && capturedResult.capturedCellIndices.includes(cellIndex);
    });

    const shouldResetQuanCoreByTurn = !previousState || state.turnState.turn === 1;
    if (shouldResetQuanCoreByTurn) {
      setQuanCoreVisibleByIndex({
        0: state.board.cells[0]?.hasQuanToken ?? false,
        6: state.board.cells[6]?.hasQuanToken ?? false
      });
    } else {
      setQuanCoreVisibleByIndex((current) => ({
        0: state.board.cells[0]?.hasQuanToken
          ? true
          : newlyCapturedQuanIndices.includes(0)
            ? (current[0] ?? false)
            : false,
        6: state.board.cells[6]?.hasQuanToken
          ? true
          : newlyCapturedQuanIndices.includes(6)
            ? (current[6] ?? false)
            : false
      }));
    }

    clearReplayTimers();

    const finalStones = state.board.cells.map((cell) => cell.stones);
    const zeroFreshStones = createZeroStones(finalStones.length);
    if (!previousState || !state.lastMove || state.turnState.turn <= previousState.turnState.turn) {
      setDisplayStones(finalStones);
      setFreshStones(zeroFreshStones);
      setDisplayScores({ ...state.scoring.byPlayerId });
      setStoneTrailAnimation(null);
      setHandStoneCount(null);
      setIsReplayingMove(false);
      setIsResolvingCapture(false);
      setPickupCellIndex(null);
      setTrailStep(0);
      return;
    }

    const move = state.lastMove;
    const previousStones = previousState.board.cells.map((cell) => cell.stones);
    const replaySteps = buildSowReplaySteps(previousStones, move.cellIndex, move.direction, {
      hasQuanTokenByIndex: previousQuanTokenByIndex
    });

    if (replaySteps.length === 0) {
      setDisplayStones(finalStones);
      setFreshStones(zeroFreshStones);
      setStoneTrailAnimation(null);
      setHandStoneCount(null);
      setIsReplayingMove(false);
      setPickupCellIndex(null);
      setTrailStep(0);
      if (shouldRunCaptureSequence) {
        runCaptureSequenceEffects({
          captureSteps: capturedResult.captureSteps,
          playerId: move.playerId,
          turn: state.turnState.turn,
          scoreByPlayerId: state.scoring.byPlayerId
        });
      } else {
        setIsResolvingCapture(false);
        setDisplayScores({ ...state.scoring.byPlayerId });
      }
      return;
    }

    setIsReplayingMove(true);
    setIsResolvingCapture(false);
    setPickupCellIndex(null);
    setTrailStep(0);

    const replayStones = [...previousStones];
    const replayFreshStones = createZeroStones(previousStones.length);
    let replayHandStones = Math.max(0, previousStones[move.cellIndex] ?? 0);
    replayStones[move.cellIndex] = 0;
    setDisplayStones([...replayStones]);
    setFreshStones([...replayFreshStones]);
    setHandStoneCount(replayHandStones);

    replaySteps.forEach((step, stepIndex) => {
      const timeoutId = window.setTimeout(() => {
        setTrailStep(stepIndex + 1);

        if (step.kind === 'pause') {
          return;
        }

        const commitTimeoutId = window.setTimeout(() => {
          if (step.kind === 'drop') {
            replayStones[step.cellIndex] += 1;
            replayFreshStones[step.cellIndex] += 1;
            replayHandStones = Math.max(0, replayHandStones - 1);
            setPickupCellIndex(null);
            setHandStoneCount(replayHandStones);
            playSowStoneSound();
          }

          if (step.kind === 'pickup') {
            const pickedStones = replayStones[step.cellIndex] ?? 0;
            replayStones[step.cellIndex] = 0;
            replayFreshStones[step.cellIndex] = 0;
            replayHandStones = Math.max(0, pickedStones);
            setPickupCellIndex(step.cellIndex);
            setHandStoneCount(replayHandStones);

            const clearPickupTimeoutId = window.setTimeout(() => {
              setPickupCellIndex((current) => (current === step.cellIndex ? null : current));
            }, Math.max(180, Math.floor(SOW_STEP_MS * 0.72)));
            timeoutIdsRef.current.push(clearPickupTimeoutId);
          }

          setDisplayStones([...replayStones]);
          setFreshStones([...replayFreshStones]);
        }, STONE_TRAVEL_COMMIT_MS);
        timeoutIdsRef.current.push(commitTimeoutId);
      }, SOW_STEP_MS * (stepIndex + 1));

      timeoutIdsRef.current.push(timeoutId);
    });

    const finalizeTimeoutId = window.setTimeout(
      () => {
        setDisplayStones(finalStones);
        setFreshStones(zeroFreshStones);
        setIsReplayingMove(false);
        setStoneTrailAnimation(null);
        setHandStoneCount(null);
        setPickupCellIndex(null);
        setTrailStep(0);
        if (shouldRunCaptureSequence) {
          runCaptureSequenceEffects({
            captureSteps: capturedResult.captureSteps,
            playerId: move.playerId,
            turn: state.turnState.turn,
            scoreByPlayerId: state.scoring.byPlayerId
          });
        } else {
          setIsResolvingCapture(false);
          setDisplayScores({ ...state.scoring.byPlayerId });
        }
      },
      SOW_STEP_MS * (replaySteps.length + 1) + FINALIZE_BUFFER_MS
    );
    timeoutIdsRef.current.push(finalizeTimeoutId);

    const boardElement = boardRef.current;
    if (!boardElement) {
      setStoneTrailAnimation(null);
      setHandStoneCount(null);
      setTrailStep(0);
      return;
    }

    const boardRect = boardElement.getBoundingClientRect();
    const pathIndices = [move.cellIndex, ...replaySteps.map((step) => step.cellIndex)];
    const points = pathIndices.map((cellIndex) => {
      const cellElement = cellRefs.current[cellIndex];
      if (!cellElement) {
        return null;
      }

      const rect = cellElement.getBoundingClientRect();
      return {
        x: rect.left - boardRect.left + rect.width / 2,
        y: rect.top - boardRect.top + rect.height / 2
      };
    });

    if (points.some((point) => point === null)) {
      setStoneTrailAnimation(null);
      setHandStoneCount(null);
      setTrailStep(0);
      return;
    }

    const safePoints = points.filter((point): point is { x: number; y: number } => point !== null);

    setStoneTrailAnimation({
      key: `${state.turnState.turn}-${move.playerId}-${move.cellIndex}-${move.direction}`,
      stoneSrc:
        previousState.board.cells[move.cellIndex]?.kind === 'quan'
          ? STONE_IMAGE_BY_KIND.quan
          : STONE_IMAGE_BY_KIND.dan,
      x: safePoints.map((point) => point.x),
      y: safePoints.map((point) => point.y)
    });
  }, [state]);

  const registerCellRef = (cellIndex: number) => (node: HTMLButtonElement | null): void => {
    cellRefs.current[cellIndex] = node;
  };

  const registerScoreCardRef = (playerId: string) => (node: HTMLDivElement | null): void => {
    scoreCardRefs.current[playerId] = node;
  };

  const isAnimatingBoard = isReplayingMove || isResolvingCapture;

  useEffect(() => {
    if (!isMyTurn || isAnimatingBoard) {
      setSelectedCellIndex(null);
    }
  }, [isMyTurn, isAnimatingBoard]);

  useEffect(() => {
    if (state.status !== 'finished') {
      setShowEndgameBanner(false);
      return;
    }

    if (isAnimatingBoard) {
      setShowEndgameBanner(false);
      return;
    }

    const showBannerTimeoutId = window.setTimeout(() => {
      setShowEndgameBanner(true);
      playGameEndSound();
    }, 260);

    return () => {
      window.clearTimeout(showBannerTimeoutId);
    };
  }, [state.status, isAnimatingBoard]);

  const sendPickAction = (direction: 'left' | 'right'): void => {
    if (selectedCellIndex === null || isAnimatingBoard) {
      return;
    }

    onAction({
      type: 'PICK_CELL',
      payload: {
        cellIndex: selectedCellIndex,
        direction
      }
    });
    setSelectedCellIndex(null);
  };

  const turnLabel = nameById[state.turnState.currentPlayerId] ?? state.turnState.currentPlayerId;
  const replayPlayerLabel = state.lastMove
    ? (nameById[state.lastMove.playerId] ?? state.lastMove.playerId)
    : turnLabel;
  const isReplayPhase = state.status === 'playing' && isAnimatingBoard;
  const replayPhaseLabel = isReplayingMove ? `Đang rải: ${replayPlayerLabel}` : `Đang ăn quân: ${replayPlayerLabel}`;
  const turnStatusLabel = isReplayPhase ? replayPhaseLabel : turnLabel;
  const playerA = state.playerOrder[0];
  const playerB = state.playerOrder[1];
  const trailPointIndex = stoneTrailAnimation ? Math.min(trailStep, stoneTrailAnimation.x.length - 1) : 0;
  const latestMoveLabel = state.lastMove
    ? `${nameById[state.lastMove.playerId] ?? state.lastMove.playerId} vừa rải ${
        state.lastMove.direction === 'left' ? 'trái' : 'phải'
      } từ ô ${state.lastMove.cellIndex + 1}`
    : null;
  const rowLegend = {
    mine: {
      label: 'Hàng của bạn',
      laneClass: 'rounded-xl border border-emerald-200/70 bg-emerald-50/55 p-1',
      cellClass: 'bg-emerald-50/80'
    },
    opponent: {
      label: 'Hàng đối thủ',
      laneClass: 'rounded-xl border border-rose-200/70 bg-rose-50/55 p-1',
      cellClass: 'bg-rose-50/80'
    }
  } as const;

  return (
    <section ref={sectionRef} className="relative space-y-4 overflow-hidden rounded-2xl border border-slate-200 bg-white/90 p-4 shadow-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink/60">Ô ăn quan</p>
          <h2 className="text-xl font-bold">Bàn #{roomId}</h2>
          <p className="text-sm text-ink/70">Lượt: {turnStatusLabel}</p>
        </div>
        <div className="grid w-full grid-cols-1 gap-2 text-sm sm:w-auto sm:grid-cols-2">
          <motion.div ref={registerScoreCardRef(playerA)} layout className="rounded-lg bg-slate-100 px-3 py-2">
            <p className="font-semibold">{nameById[playerA] ?? 'Player A'}</p>
            <p>Điểm: {displayScores[playerA] ?? 0}</p>
          </motion.div>
          <motion.div ref={registerScoreCardRef(playerB)} layout className="rounded-lg bg-slate-100 px-3 py-2">
            <p className="font-semibold">{nameById[playerB] ?? 'Player B'}</p>
            <p>Điểm: {displayScores[playerB] ?? 0}</p>
          </motion.div>
        </div>
      </div>

      {latestMoveLabel && <p className="text-xs text-ink/60">Nước gần nhất: {latestMoveLabel}</p>}

      <details className="rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold text-ink">Luật chơi nhanh</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-ink/80 md:text-sm">
          <li>Đến lượt, chọn một ô dân bên bạn còn quân rồi chọn hướng rải trái hoặc phải.</li>
          <li>Rải từng quân một; nếu ô kế tiếp là ô dân còn quân, bốc toàn bộ ô đó và tiếp tục rải cùng hướng.</li>
          <li>Không bốc quân ở 2 ô quan để rải tiếp.</li>
          <li>Nếu sau quân cuối là ô trống, bạn ăn quân ở ô ngay sau ô trống (có thể ăn dây chuyền).</li>
          <li>Ăn được 1 quan lớn sẽ cộng thêm 10 điểm thưởng.</li>
          <li>Khi 5 ô dân bên mình trống, hệ thống sẽ rải lại 1 quân mỗi ô nếu bạn có đủ 5 điểm.</li>
          <li>Nếu không đủ điểm để rải lại hoặc cả 2 quan lớn đã bị ăn, ván sẽ kết thúc.</li>
          <li>Khi chốt ván, chỉ tính đá trên ô quan còn quan lớn; ô quan đã mất quan lớn sẽ không cộng điểm.</li>
        </ul>
      </details>

      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.1em]">
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-1 text-emerald-700">
          {rowLegend.mine.label}
        </span>
        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-1 text-rose-700">
          {rowLegend.opponent.label}
        </span>
      </div>

      {state.status === 'playing' && (
        <motion.div
          initial={{ opacity: 0.96, scale: 0.99 }}
          animate={
            isReplayPhase
              ? { opacity: 1, scale: 1 }
              : isMyTurn
              ? {
                  opacity: 1,
                  scale: [1, 1.008, 1],
                  boxShadow: [
                    '0 6px 14px rgba(20, 184, 166, 0.14)',
                    '0 10px 18px rgba(14, 165, 233, 0.24)',
                    '0 6px 14px rgba(20, 184, 166, 0.14)'
                  ]
                }
              : { opacity: 1, scale: 1 }
          }
          transition={{
            duration: 1.5,
            repeat: !isReplayPhase && isMyTurn ? Number.POSITIVE_INFINITY : 0,
            ease: 'easeInOut'
          }}
          className={`rounded-xl border px-4 py-2 text-center ${
            isReplayPhase
              ? 'border-cyan-300 bg-cyan-100'
              : isMyTurn
                ? 'border-emerald-300 bg-emerald-100'
                : 'border-slate-300 bg-slate-100'
          }`}
        >
          <p
            className={`text-base font-semibold ${
              isReplayPhase ? 'text-cyan-800' : isMyTurn ? 'text-emerald-800' : 'text-slate-700'
            }`}
          >
            {isReplayPhase
              ? isReplayingMove
                ? `Đang rải quân: ${replayPlayerLabel}`
                : `Đang xử lý ăn quân: ${replayPlayerLabel}`
              : isMyTurn
                ? 'Đến lượt bạn'
                : `Đến lượt: ${turnLabel}`}
          </p>
        </motion.div>
      )}

      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <div
          ref={boardRef}
          className="relative mx-auto grid min-w-[740px] grid-cols-[120px,minmax(480px,1fr),120px] gap-2 md:grid-cols-[128px,minmax(0,1fr),128px]"
        >
          <div className={`h-full ${QUAN_CELL_WIDTH_CLASS} row-span-2`}>
            <OAnQuanCell
              cell={state.board.cells[leftQuanIndex]}
              selected={selectedCellIndex === leftQuanIndex}
              disabled={true}
              onClick={() => undefined}
              cellRef={registerCellRef(leftQuanIndex)}
              stoneCount={displayStones[leftQuanIndex]}
              freshStoneCount={freshStones[leftQuanIndex]}
              showQuanCore={quanCoreVisibleByIndex[leftQuanIndex]}
              isLifting={pickupCellIndex === leftQuanIndex}
              isCapturedQuan={capturedQuanIndices.includes(leftQuanIndex)}
              isImpactedEmpty={impactedEmptyIndices.includes(leftQuanIndex)}
              className="h-full min-h-0"
            />
          </div>

          <div className={`col-start-2 row-start-1 ${rowLegend.opponent.laneClass}`}>
            <div className="grid grid-cols-5 gap-2">
              {topRow.map((cellIndex) => {
                const cell = state.board.cells[cellIndex];
                const visibleStones = displayStones[cellIndex] ?? cell.stones;
                const selectable = !isAnimatingBoard && isMyTurn && ownedIndices.includes(cellIndex) && visibleStones > 0;
                return (
                  <OAnQuanCell
                    key={cell.index}
                    cell={cell}
                    selected={selectedCellIndex === cell.index}
                    disabled={!selectable}
                    onClick={() => setSelectedCellIndex(cell.index)}
                    cellRef={registerCellRef(cell.index)}
                    stoneCount={visibleStones}
                    freshStoneCount={freshStones[cellIndex]}
                    isLifting={pickupCellIndex === cellIndex}
                    isCapturedDan={capturedDanIndices.includes(cellIndex)}
                    isImpactedEmpty={impactedEmptyIndices.includes(cellIndex)}
                    className={rowLegend.opponent.cellClass}
                  />
                );
              })}
            </div>
          </div>

          <div className={`h-full ${QUAN_CELL_WIDTH_CLASS} col-start-3 row-start-1 row-span-2`}>
            <OAnQuanCell
              cell={state.board.cells[rightQuanIndex]}
              selected={selectedCellIndex === rightQuanIndex}
              disabled={true}
              onClick={() => undefined}
              cellRef={registerCellRef(rightQuanIndex)}
              stoneCount={displayStones[rightQuanIndex]}
              freshStoneCount={freshStones[rightQuanIndex]}
              showQuanCore={quanCoreVisibleByIndex[rightQuanIndex]}
              isLifting={pickupCellIndex === rightQuanIndex}
              isCapturedQuan={capturedQuanIndices.includes(rightQuanIndex)}
              isImpactedEmpty={impactedEmptyIndices.includes(rightQuanIndex)}
              className="h-full min-h-0"
            />
          </div>

          <div className={`col-start-2 row-start-2 ${rowLegend.mine.laneClass}`}>
            <div className="grid grid-cols-5 gap-2">
              {bottomRow.map((cellIndex) => {
                const cell = state.board.cells[cellIndex];
                const visibleStones = displayStones[cellIndex] ?? cell.stones;
                const selectable = !isAnimatingBoard && isMyTurn && ownedIndices.includes(cellIndex) && visibleStones > 0;
                return (
                  <OAnQuanCell
                    key={cell.index}
                    cell={cell}
                    selected={selectedCellIndex === cell.index}
                    disabled={!selectable}
                    onClick={() => setSelectedCellIndex(cell.index)}
                    cellRef={registerCellRef(cell.index)}
                    stoneCount={visibleStones}
                    freshStoneCount={freshStones[cellIndex]}
                    isLifting={pickupCellIndex === cellIndex}
                    isCapturedDan={capturedDanIndices.includes(cellIndex)}
                    isImpactedEmpty={impactedEmptyIndices.includes(cellIndex)}
                    className={rowLegend.mine.cellClass}
                  />
                );
              })}
            </div>
          </div>

          {stoneTrailAnimation && (
            <>
              <motion.img
                key={stoneTrailAnimation.key}
                src={stoneTrailAnimation.stoneSrc}
                alt=""
                aria-hidden
                className="pointer-events-none absolute z-20 h-6 w-6 -translate-x-1/2 -translate-y-1/2 drop-shadow-lg"
                initial={{
                  opacity: 1,
                  scale: 0.9,
                  x: stoneTrailAnimation.x[0],
                  y: stoneTrailAnimation.y[0]
                }}
                animate={{
                  opacity: 1,
                  scale: [1, 1.08, 1],
                  x: stoneTrailAnimation.x[trailPointIndex],
                  y: stoneTrailAnimation.y[trailPointIndex]
                }}
                transition={{
                  x: { duration: Math.max(0.18, STONE_TRAVEL_COMMIT_MS / 1000), ease: 'easeInOut' },
                  y: { duration: Math.max(0.18, STONE_TRAVEL_COMMIT_MS / 1000), ease: 'easeInOut' },
                  scale: { duration: Math.max(0.18, STONE_TRAVEL_COMMIT_MS / 1000), ease: 'easeOut' }
                }}
              />
              {isReplayingMove && handStoneCount !== null && (
                <motion.div
                  key={`${stoneTrailAnimation.key}-hand`}
                  initial={{
                    opacity: 1,
                    x: stoneTrailAnimation.x[0],
                    y: stoneTrailAnimation.y[0] - 24
                  }}
                  animate={{
                    opacity: 1,
                    x: stoneTrailAnimation.x[trailPointIndex],
                    y: stoneTrailAnimation.y[trailPointIndex] - 24
                  }}
                  transition={{
                    x: { duration: Math.max(0.18, STONE_TRAVEL_COMMIT_MS / 1000), ease: 'easeInOut' },
                    y: { duration: Math.max(0.18, STONE_TRAVEL_COMMIT_MS / 1000), ease: 'easeInOut' }
                  }}
                  className="pointer-events-none absolute z-[22] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300 bg-white/95 px-2 py-0.5 text-[11px] font-bold text-cyan-700 shadow-sm md:text-xs"
                >
                  Còn: {handStoneCount}
                </motion.div>
              )}
            </>
          )}
        </div>
      </div>

      {state.status === 'playing' && (
        <motion.div layout className="flex flex-col gap-2 rounded-xl border border-cyan-200 bg-cyan-50 p-3 sm:flex-row sm:items-center">
          <p className="text-sm">
            {isReplayingMove
              ? 'Đang rải quân từng viên...'
              : isResolvingCapture
                ? 'Đang đập ô trống và ăn quân...'
                : isMyTurn
                ? 'Chọn ô hợp lệ của bạn, rồi chọn hướng rải quân.'
                : 'Đang chờ đối thủ đi.'}
          </p>
          {isReplayingMove && handStoneCount !== null && (
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-cyan-700">Đá trên tay: {handStoneCount}</p>
          )}
          <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
            <button
              type="button"
              disabled={!isMyTurn || selectedCellIndex === null || isAnimatingBoard}
              className="flex-1 rounded-lg bg-lagoon px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              onClick={() => sendPickAction('left')}
            >
              Đi trái
            </button>
            <button
              type="button"
              disabled={!isMyTurn || selectedCellIndex === null || isAnimatingBoard}
              className="flex-1 rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
              onClick={() => sendPickAction('right')}
            >
              Đi phải
            </button>
          </div>
        </motion.div>
      )}

      {showEndgameBanner && (
        <motion.div
          initial={{ opacity: 0, scale: 0.92, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          className="rounded-2xl border-2 border-rose-300 bg-gradient-to-br from-rose-50 via-amber-50 to-orange-50 px-6 py-7 text-center"
        >
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-rose-500">Endgame</p>
          <p className="mt-2 text-3xl font-extrabold text-rose-700 md:text-4xl">Ván đấu đã kết thúc</p>
          <p className="mt-2 text-base font-semibold text-rose-800 md:text-lg">
            {state.winnerId ? `Người thắng: ${nameById[state.winnerId] ?? state.winnerId}` : 'Kết quả hòa'}
          </p>
        </motion.div>
      )}

      {quanCaptureAnimations.map((animation) => {
        const arcX = (animation.fromX + animation.toX) / 2;
        const arcY = Math.min(animation.fromY, animation.toY) - 64;

        return (
          <div key={animation.key} className="pointer-events-none absolute inset-0 z-40">
            <motion.div
              initial={{ opacity: 0, scale: 0.6, x: animation.fromX, y: animation.fromY }}
              animate={{ opacity: [0, 1, 0], scale: [0.6, 1.18, 0.84], y: [animation.fromY, animation.fromY - 28, animation.fromY - 40] }}
              transition={{ duration: 0.85, ease: 'easeOut' }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500/15 px-3 py-1 text-xs font-bold uppercase tracking-[0.08em] text-rose-700"
            >
              Ăn cờ!
            </motion.div>
            <motion.img
              src="/assets/o-an-quan/stone-quan-core.svg"
              alt=""
              aria-hidden
              initial={{ x: animation.fromX, y: animation.fromY, scale: 0.95, opacity: 1 }}
              animate={{
                x: [animation.fromX, arcX, animation.toX],
                y: [animation.fromY, arcY, animation.toY],
                scale: [0.95, 1.06, 0.82],
                opacity: [1, 1, 0]
              }}
              transition={{ duration: 1.1, ease: 'easeInOut' }}
              onAnimationComplete={() => {
                setQuanCoreVisibleByIndex((current) => ({
                  ...current,
                  [animation.targetIndex]: false
                }));
                setQuanCaptureAnimations((current) => current.filter((item) => item.key !== animation.key));
              }}
              className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_6px_8px_rgba(159,18,57,0.4)]"
            />
          </div>
        );
      })}

      {emptyImpactAnimations.map((animation) => (
        <div key={animation.key} className="pointer-events-none absolute inset-0 z-[35]">
          <motion.img
            src="/assets/o-an-quan/hand-slap.svg"
            alt=""
            aria-hidden
            initial={{ x: animation.x, y: animation.y - 38, opacity: 0, scale: 0.72, rotate: -8 }}
            animate={{
              x: animation.x,
              y: [animation.y - 38, animation.y - 8, animation.y + 4],
              opacity: [0, 1, 0],
              scale: [0.72, 1.14, 0.92],
              rotate: [-8, 2, 0]
            }}
            transition={{ duration: 0.72, ease: 'easeInOut' }}
            onAnimationComplete={() => {
              setEmptyImpactAnimations((current) => current.filter((item) => item.key !== animation.key));
            }}
            className="absolute h-12 w-12 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_8px_12px_rgba(15,23,42,0.28)] md:h-14 md:w-14"
          />
        </div>
      ))}

      {danCaptureAnimations.map((animation) => {
        const arcX = (animation.fromX + animation.toX) / 2;
        const arcY = Math.min(animation.fromY, animation.toY) - 44;

        return (
          <div key={animation.key} className="pointer-events-none absolute inset-0 z-30">
            <motion.div
              initial={{ opacity: 0, scale: 0.7, x: animation.fromX, y: animation.fromY }}
              animate={{ opacity: [0, 1, 0], scale: [0.7, 1.08, 0.88], y: [animation.fromY, animation.fromY - 20, animation.fromY - 28] }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
              className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.08em] text-amber-700 md:text-xs"
            >
              Ăn quân!
            </motion.div>
            <motion.img
              src="/assets/o-an-quan/stone-dan-fresh.svg"
              alt=""
              aria-hidden
              initial={{ x: animation.fromX, y: animation.fromY, scale: 0.86, opacity: 1 }}
              animate={{
                x: [animation.fromX, arcX, animation.toX],
                y: [animation.fromY, arcY, animation.toY],
                scale: [0.86, 1, 0.78],
                opacity: [1, 1, 0]
              }}
              transition={{ duration: 0.9, ease: 'easeInOut' }}
              onAnimationComplete={() => {
                setDanCaptureAnimations((current) => current.filter((item) => item.key !== animation.key));
              }}
              className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_4px_6px_rgba(180,83,9,0.36)]"
            />
          </div>
        );
      })}

    </section>
  );
}
