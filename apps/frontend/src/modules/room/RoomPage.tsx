'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { DI_SAN_VIET_GAME_TYPE } from '@board-kit/game-di-san-viet';
import { GameRenderer } from './GameRenderer';
import { useRoomStore } from '../../store/useRoomStore';

interface RoomPageProps {
  roomId: string;
}

const RPS_OPTIONS = [
  ['scissors', 'Kéo', '/assets/rps/keo.svg'],
  ['rock', 'Búa', '/assets/rps/bua.svg'],
  ['paper', 'Bao', '/assets/rps/bao.svg']
] as const;

const RPS_LABEL_BY_CHOICE: Record<'rock' | 'paper' | 'scissors', string> = {
  rock: 'Búa',
  paper: 'Bao',
  scissors: 'Kéo'
};

const RPS_ICON_BY_CHOICE: Record<'rock' | 'paper' | 'scissors', string> = {
  rock: '/assets/rps/bua.svg',
  paper: '/assets/rps/bao.svg',
  scissors: '/assets/rps/keo.svg'
};

export function RoomPage({ roomId }: RoomPageProps) {
  const {
    player,
    roomState,
    gameError,
    connect,
    joinRoom,
    leaveRoom,
    setReady,
    startRoom,
    sendRematch,
    sendRpsChoice,
    clearError
  } = useRoomStore();
  const [joinDisplayName, setJoinDisplayName] = useState(player.displayName);
  const [hasSubmittedJoinName, setHasSubmittedJoinName] = useState(false);
  const [joinNameError, setJoinNameError] = useState<string | null>(null);
  const [showRpsResultAnimation, setShowRpsResultAnimation] = useState(false);
  const hasJoinedRef = useRef(false);
  const rpsHideTimeoutIdRef = useRef<number | null>(null);
  const lastRpsRevealKeyRef = useRef<string | null>(null);

  useEffect(() => {
    hasJoinedRef.current = false;
    setHasSubmittedJoinName(false);
    setJoinNameError(null);
    setJoinDisplayName(player.displayName);
  }, [roomId]);

  const currentRoom = roomState?.room.id === roomId ? roomState : null;

  useEffect(() => {
    if (currentRoom && !hasSubmittedJoinName) {
      hasJoinedRef.current = true;
      setHasSubmittedJoinName(true);
    }
  }, [currentRoom, hasSubmittedJoinName]);

  useEffect(() => {
    if (!hasSubmittedJoinName || hasJoinedRef.current) {
      return;
    }

    const normalizedDisplayName = joinDisplayName.trim();
    if (!normalizedDisplayName) {
      return;
    }

    hasJoinedRef.current = true;
    connect(normalizedDisplayName);
    joinRoom({ roomId, displayName: normalizedDisplayName });
  }, [connect, hasSubmittedJoinName, joinDisplayName, joinRoom, roomId]);

  const me = currentRoom?.players.find((candidate) => candidate.playerId === player.playerId);
  const isHost = currentRoom?.room.hostId === player.playerId;
  const rematchRequesterId = currentRoom?.rematch.requestedByPlayerId ?? null;
  const rematchRequesterName = rematchRequesterId
    ? currentRoom?.players.find((candidate) => candidate.playerId === rematchRequesterId)?.displayName ?? rematchRequesterId
    : null;
  const preMatch = currentRoom?.preMatch;
  const isFinished = currentRoom?.room.status === 'finished';
  const isWaiting = currentRoom?.room.status === 'waiting';
  const isRpsPicking = Boolean(currentRoom && isWaiting && preMatch?.status === 'picking');
  const myRpsChoice = me ? preMatch?.myChoice ?? null : null;
  const canSubmitRpsChoice = Boolean(me && isRpsPicking && !myRpsChoice);
  const allPlayersOnline = currentRoom ? currentRoom.players.every((candidate) => candidate.isConnected) : false;
  const canRequestRematch = Boolean(me && isFinished && !rematchRequesterId);
  const canAcceptRematch = Boolean(me && isFinished && rematchRequesterId && rematchRequesterId !== me.playerId);
  const hasRequestedRematch = Boolean(me && isFinished && rematchRequesterId === me.playerId);
  const canStart = currentRoom
    ? currentRoom.room.status === 'waiting' &&
      currentRoom.preMatch.status === 'idle' &&
      isHost &&
      currentRoom.players.length === currentRoom.room.maxPlayers &&
      currentRoom.players.every((candidate) => candidate.isReady || candidate.playerId === currentRoom.room.hostId)
    : false;
  const opponent = currentRoom?.players.find((candidate) => candidate.playerId !== player.playerId) ?? null;
  const latestRpsResolution = preMatch?.lastResolution ?? null;
  const myRevealChoice = me && latestRpsResolution ? latestRpsResolution.choicesByPlayerId[me.playerId] ?? null : null;
  const opponentRevealChoice =
    opponent && latestRpsResolution ? latestRpsResolution.choicesByPlayerId[opponent.playerId] ?? null : null;
  const hasRpsRevealData = Boolean(me && opponent && latestRpsResolution && myRevealChoice && opponentRevealChoice);
  const isTieResult = Boolean(latestRpsResolution && !latestRpsResolution.winnerPlayerId);
  const isMeRpsWinner = Boolean(latestRpsResolution?.winnerPlayerId && me && latestRpsResolution.winnerPlayerId === me.playerId);
  const isOpponentRpsWinner = Boolean(
    latestRpsResolution?.winnerPlayerId && opponent && latestRpsResolution.winnerPlayerId === opponent.playerId
  );
  const isDiSanVietScene = Boolean(currentRoom && currentRoom.room.gameType === DI_SAN_VIET_GAME_TYPE);

  const roomLink = useMemo(() => {
    if (typeof window === 'undefined') {
      return '';
    }
    return `${window.location.origin}/room/${roomId}`;
  }, [roomId]);

  const copyRoomLink = async (): Promise<void> => {
    if (!roomLink) {
      return;
    }

    await navigator.clipboard.writeText(roomLink);
  };

  const leaveAndGoHome = (): void => {
    clearError();
    leaveRoom(roomId);
    window.location.assign('/');
  };

  const submitJoinName = (): void => {
    const normalizedDisplayName = joinDisplayName.trim();
    if (!normalizedDisplayName) {
      setJoinNameError('Vui lòng nhập tên trước khi vào phòng.');
      return;
    }

    setJoinNameError(null);
    clearError();
    setHasSubmittedJoinName(true);
  };

  const handleRpsChoice = (choice: 'rock' | 'paper' | 'scissors'): void => {
    if (!canSubmitRpsChoice) {
      return;
    }

    sendRpsChoice({ roomId, choice });
  };

  useEffect(() => {
    return () => {
      if (rpsHideTimeoutIdRef.current) {
        window.clearTimeout(rpsHideTimeoutIdRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!currentRoom || !currentRoom.preMatch.lastResolution) {
      setShowRpsResultAnimation(false);
      return;
    }

    const revealChoicesCount = Object.keys(currentRoom.preMatch.lastResolution.choicesByPlayerId).length;
    if (revealChoicesCount < 2) {
      setShowRpsResultAnimation(false);
      return;
    }

    const revealKey = `${currentRoom.preMatch.lastResolution.resolvedAt}:${currentRoom.preMatch.lastResolution.round}:${
      currentRoom.preMatch.lastResolution.winnerPlayerId ?? 'tie'
    }`;
    if (lastRpsRevealKeyRef.current === revealKey) {
      return;
    }

    lastRpsRevealKeyRef.current = revealKey;
    setShowRpsResultAnimation(true);
    if (rpsHideTimeoutIdRef.current) {
      window.clearTimeout(rpsHideTimeoutIdRef.current);
    }
    rpsHideTimeoutIdRef.current = window.setTimeout(() => {
      setShowRpsResultAnimation(false);
      rpsHideTimeoutIdRef.current = null;
    }, 4200);
  }, [
    currentRoom?.preMatch.lastResolution
  ]);

  if (currentRoom && isDiSanVietScene) {
    return (
      <main className="relative min-h-screen w-full overflow-hidden bg-slate-950">
        {gameError && (
          <p className="absolute left-3 right-3 top-16 z-50 rounded-lg border border-rose-300/50 bg-rose-600/20 px-4 py-3 text-sm text-rose-100 md:left-4 md:right-auto md:max-w-xl">
            {gameError}
          </p>
        )}

        <div className="h-screen w-screen p-2 md:p-3">
          <GameRenderer
            roomId={roomId}
            gameType={currentRoom.room.gameType}
            gameState={currentRoom.gameState}
            players={currentRoom.players}
            roomStatus={currentRoom.room.status}
            preMatchStatus={currentRoom.preMatch.status}
            onCopyRoomLink={() => void copyRoomLink()}
            onLeaveRoom={leaveAndGoHome}
          />
        </div>

        {currentRoom.room.status !== 'playing' && (
          <section className="pointer-events-none absolute right-3 top-3 z-40 flex w-[min(360px,calc(100vw-1.5rem))] flex-col items-end gap-2 md:right-4 md:top-4">
            <div className="pointer-events-auto w-full rounded-2xl border border-cyan-100/20 bg-slate-950/70 p-3 shadow-[0_18px_32px_rgba(2,6,23,0.5)] backdrop-blur-md">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-200/85">Room #{roomId}</p>
              <p className="mt-1 text-sm font-semibold text-slate-100">
                Trạng thái: {currentRoom.room.status}
                {currentRoom.room.status === 'waiting' && currentRoom.preMatch.status === 'picking' ? ' (đang oẳn tù tì)' : ''}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="rounded-lg bg-slate-900/70 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
                  onClick={() => void copyRoomLink()}
                >
                  Copy link phòng
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-slate-900/70 px-3 py-2 text-sm font-semibold text-white transition hover:bg-slate-900"
                  onClick={leaveAndGoHome}
                >
                  Rời phòng
                </button>
              </div>
            </div>

            {me && currentRoom.room.status === 'waiting' && (
              <details
                open={isRpsPicking}
                className="pointer-events-auto w-full rounded-2xl border border-cyan-100/20 bg-slate-950/70 p-3 shadow-[0_18px_32px_rgba(2,6,23,0.5)] backdrop-blur-md"
              >
                <summary className="cursor-pointer list-none text-sm font-semibold uppercase tracking-[0.14em] text-cyan-100/85">
                  Players
                </summary>
                <ul className="mt-3 space-y-2">
                  {currentRoom.players
                    .slice()
                    .sort((a, b) => a.seatIndex - b.seatIndex)
                    .map((candidate) => (
                      <li
                        key={candidate.playerId}
                        className="flex items-center justify-between rounded-lg border border-slate-400/30 bg-slate-900/40 px-3 py-2 text-sm"
                      >
                        <div>
                          <p className="font-medium text-slate-100">
                            {candidate.displayName}
                            {candidate.playerId === currentRoom.room.hostId ? ' (Host)' : ''}
                          </p>
                          <p className="text-xs text-slate-300/85">Seat {candidate.seatIndex + 1}</p>
                          {isRpsPicking && (
                            <p
                              className={`text-xs ${
                                currentRoom.preMatch.submittedPlayerIds.includes(candidate.playerId)
                                  ? 'text-emerald-300'
                                  : 'text-slate-400'
                              }`}
                            >
                              {currentRoom.preMatch.submittedPlayerIds.includes(candidate.playerId) ? 'Đã ra tay' : 'Chưa ra tay'}
                            </p>
                          )}
                        </div>
                        <span
                          className={`rounded-full px-2 py-1 text-xs font-semibold ${
                            candidate.isConnected
                              ? candidate.isReady
                                ? 'bg-emerald-400/20 text-emerald-200'
                                : 'bg-slate-700/65 text-slate-200'
                              : 'bg-rose-400/20 text-rose-200'
                          }`}
                        >
                          {candidate.isConnected ? (candidate.isReady ? 'Ready' : 'Idle') : 'Offline'}
                        </span>
                      </li>
                    ))}
                </ul>
              </details>
            )}

            {me && currentRoom.room.status === 'waiting' && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto w-full space-y-3 rounded-2xl border border-cyan-100/20 bg-slate-950/70 p-3 shadow-[0_18px_32px_rgba(2,6,23,0.5)] backdrop-blur-md"
              >
                <button
                  className={`w-full rounded-lg px-3 py-2 text-sm font-semibold text-white ${
                    me.isReady ? 'bg-slate-500' : 'bg-cyan-600'
                  }`}
                  type="button"
                  onClick={() => setReady(roomId, !me.isReady)}
                  disabled={isRpsPicking}
                >
                  {me.isReady ? 'Bỏ Ready' : 'Ready'}
                </button>

                {isHost && (
                  <button
                    className="w-full rounded-lg bg-amber-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
                    type="button"
                    onClick={() => startRoom(roomId)}
                    disabled={!canStart}
                  >
                    Start game (oẳn tù tì)
                  </button>
                )}

                {isRpsPicking && (
                  <p className="rounded-lg bg-cyan-200/10 px-3 py-2 text-xs text-cyan-100">
                    {currentRoom.preMatch.message ?? 'Đang chờ 2 người chơi ra tay.'}
                  </p>
                )}
              </motion.div>
            )}

            {me && isFinished && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="pointer-events-auto w-full space-y-3 rounded-2xl border border-cyan-100/20 bg-slate-950/68 p-3 shadow-[0_18px_32px_rgba(2,6,23,0.5)] backdrop-blur-md"
              >
                <h3 className="text-base font-semibold text-slate-100">Chơi lại</h3>

                {canRequestRematch && (
                  <>
                    <button
                      className="w-full rounded-lg bg-cyan-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={!allPlayersOnline}
                      onClick={() => sendRematch({ roomId, action: 'request' })}
                    >
                      Yêu cầu chơi lại
                    </button>
                    {!allPlayersOnline && <p className="text-xs text-amber-200">Cần đủ 2 người online để gửi yêu cầu chơi lại.</p>}
                  </>
                )}

                {hasRequestedRematch && (
                  <p className="rounded-lg bg-cyan-200/10 px-3 py-2 text-sm text-cyan-100">
                    Đã gửi yêu cầu chơi lại. Đang chờ đối thủ chấp thuận.
                  </p>
                )}

                {canAcceptRematch && (
                  <div className="space-y-2">
                    <p className="rounded-lg bg-amber-300/12 px-3 py-2 text-sm text-amber-100">
                      {rematchRequesterName} đang yêu cầu chơi lại.
                    </p>
                    <button
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={!allPlayersOnline}
                      onClick={() => sendRematch({ roomId, action: 'accept' })}
                    >
                      Chấp thuận chơi lại
                    </button>
                    {!allPlayersOnline && <p className="text-xs text-amber-200">Cần đủ 2 người online để bắt đầu ván mới.</p>}
                  </div>
                )}
              </motion.div>
            )}

            {currentRoom.preMatch.status === 'revealed' && currentRoom.preMatch.message && !showRpsResultAnimation && (
              <div className="pointer-events-auto rounded-xl border border-emerald-200/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-100">
                {currentRoom.preMatch.message}
              </div>
            )}
          </section>
        )}

        <AnimatePresence>
          {isRpsPicking && me && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 z-[70] flex items-center justify-center bg-slate-950/55 px-4 py-6 backdrop-blur-sm"
            >
              <motion.div
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 10, scale: 0.98 }}
                transition={{ duration: 0.22 }}
                className="w-full max-w-xl rounded-2xl border border-cyan-100/30 bg-[linear-gradient(150deg,rgba(8,47,73,0.9),rgba(15,23,42,0.92))] p-4 shadow-[0_28px_58px_rgba(2,6,23,0.62)]"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-100/85">Oẳn tù tì chọn người đi trước</p>
                <p className="mt-1 text-sm text-cyan-100/95">
                  {currentRoom.preMatch.message ?? 'Cả hai người chơi chọn kéo, búa, bao. Khi đủ lựa chọn, hệ thống sẽ tự bắt đầu ván.'}
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {RPS_OPTIONS.map(([choice, label, iconSrc]) => (
                    <button
                      key={choice}
                      type="button"
                      className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-sm font-semibold transition ${
                        myRpsChoice === choice
                          ? 'border-cyan-300 bg-cyan-500/80 text-white'
                          : 'border-cyan-100/40 bg-slate-900/45 text-cyan-50 hover:bg-slate-900/65'
                      }`}
                      onClick={() => handleRpsChoice(choice)}
                      disabled={!canSubmitRpsChoice}
                    >
                      <img src={iconSrc} alt="" aria-hidden className="h-10 w-10 object-contain md:h-11 md:w-11" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-xs font-medium text-cyan-100">
                  Lựa chọn của bạn: {myRpsChoice ? RPS_LABEL_BY_CHOICE[myRpsChoice] : 'Chưa chọn'}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {showRpsResultAnimation && hasRpsRevealData && me && opponent && myRevealChoice && opponentRevealChoice && (
            <motion.div
              key={`rps-result-${latestRpsResolution?.resolvedAt ?? 'none'}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center px-4"
            >
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="absolute inset-0 bg-slate-900/38 backdrop-blur-[1.5px]"
              />
              <motion.div
                initial={{ opacity: 0, y: 22, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.97 }}
                transition={{ duration: 0.34, ease: 'easeOut' }}
                className={`relative w-full max-w-md rounded-2xl border p-4 shadow-2xl ${
                  isTieResult
                    ? 'border-slate-300 bg-gradient-to-br from-slate-50 via-zinc-50 to-slate-100'
                    : 'border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50'
                }`}
              >
                <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${isTieResult ? 'text-slate-700' : 'text-amber-700'}`}>
                  Kết quả oẳn tù tì
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <motion.div
                    initial={{ opacity: 0, x: -14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.08, duration: 0.24 }}
                    className={`rounded-xl border px-3 py-2 ${
                      isTieResult
                        ? 'border-slate-300 bg-slate-50'
                        : isMeRpsWinner
                          ? 'border-emerald-300 bg-emerald-50'
                          : 'border-slate-200 bg-white/90'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-ink/70">Bạn</p>
                    <img
                      src={RPS_ICON_BY_CHOICE[myRevealChoice]}
                      alt=""
                      aria-hidden
                      className="mx-auto mt-1 h-12 w-12 object-contain"
                    />
                    <p className="mt-1 text-center text-sm font-bold text-ink">{RPS_LABEL_BY_CHOICE[myRevealChoice]}</p>
                  </motion.div>

                  <motion.div
                    initial={{ opacity: 0, x: 14 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.14, duration: 0.24 }}
                    className={`rounded-xl border px-3 py-2 ${
                      isTieResult
                        ? 'border-slate-300 bg-slate-50'
                        : isOpponentRpsWinner
                          ? 'border-emerald-300 bg-emerald-50'
                          : 'border-slate-200 bg-white/90'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-ink/70">{opponent.displayName}</p>
                    <img
                      src={RPS_ICON_BY_CHOICE[opponentRevealChoice]}
                      alt=""
                      aria-hidden
                      className="mx-auto mt-1 h-12 w-12 object-contain"
                    />
                    <p className="mt-1 text-center text-sm font-bold text-ink">{RPS_LABEL_BY_CHOICE[opponentRevealChoice]}</p>
                  </motion.div>
                </div>
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.22, duration: 0.22 }}
                  className={`mt-3 rounded-lg bg-white/75 px-2 py-1 text-center text-sm font-semibold ${
                    isTieResult ? 'text-slate-800' : 'text-amber-900'
                  }`}
                >
                  {latestRpsResolution?.message ?? currentRoom.preMatch.message}
                </motion.p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-4 px-5 py-8">
      <header className="rounded-2xl border border-white/70 bg-white/85 p-4 shadow-panel backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-ink/60">Room</p>
            <h1 className="text-2xl font-bold">#{roomId}</h1>
            {currentRoom && (
              <p className="text-sm text-ink/70">
                Trạng thái: {currentRoom.room.status}
                {currentRoom.room.status === 'waiting' && currentRoom.preMatch.status === 'picking' ? ' (đang oẳn tù tì)' : ''}
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-ink transition hover:bg-slate-50"
              onClick={() => void copyRoomLink()}
              type="button"
            >
              Copy link phòng
            </button>
            <Link
              href="/"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-ink transition hover:bg-slate-50"
              onClick={() => {
                clearError();
                leaveRoom(roomId);
              }}
            >
              Rời phòng
            </Link>
          </div>
        </div>
      </header>

      {gameError && <p className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-600">{gameError}</p>}

      {!currentRoom && !hasSubmittedJoinName && (
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="mx-auto w-full max-w-lg rounded-2xl border border-slate-200 bg-white/90 p-5 shadow-panel"
        >
          <h2 className="text-xl font-bold">Nhập tên để vào phòng</h2>
          <p className="mt-1 text-sm text-ink/70">Tên này sẽ hiển thị cho người chơi còn lại trong phòng.</p>
          <label className="mt-4 block text-sm font-semibold text-ink" htmlFor="join-display-name">
            Tên hiển thị
          </label>
          <input
            id="join-display-name"
            className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-lagoon focus:ring-2 focus:ring-cyan-200"
            value={joinDisplayName}
            maxLength={32}
            onChange={(event) => setJoinDisplayName(event.target.value)}
            placeholder="Ví dụ: Duyên"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                submitJoinName();
              }
            }}
          />
          {joinNameError && <p className="mt-2 text-sm text-rose-600">{joinNameError}</p>}
          <button
            type="button"
            className="mt-4 w-full rounded-lg bg-lagoon px-4 py-2 text-sm font-semibold text-white"
            onClick={submitJoinName}
          >
            Vào phòng
          </button>
        </motion.section>
      )}

      {!currentRoom && hasSubmittedJoinName && (
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-sm">
          Đang join phòng... Nếu phòng không tồn tại, hệ thống sẽ báo lỗi ở trên.
        </div>
      )}

      {currentRoom && (
        <section className="grid gap-4 lg:grid-cols-[320px,1fr]">
          <aside className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white/85 p-4">
              <h2 className="text-lg font-semibold">Players</h2>
              <ul className="mt-3 space-y-2">
                {currentRoom.players
                  .slice()
                  .sort((a, b) => a.seatIndex - b.seatIndex)
                  .map((candidate) => (
                    <li
                      key={candidate.playerId}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    >
                      <div>
                        <p className="font-medium">
                          {candidate.displayName}
                          {candidate.playerId === currentRoom.room.hostId ? ' (Host)' : ''}
                        </p>
                        <p className="text-xs text-ink/60">Seat {candidate.seatIndex + 1}</p>
                        {isRpsPicking && (
                          <p className={`text-xs ${currentRoom.preMatch.submittedPlayerIds.includes(candidate.playerId) ? 'text-emerald-700' : 'text-slate-500'}`}>
                            {currentRoom.preMatch.submittedPlayerIds.includes(candidate.playerId) ? 'Đã ra tay' : 'Chưa ra tay'}
                          </p>
                        )}
                      </div>
                      <span
                        className={`rounded-full px-2 py-1 text-xs font-semibold ${
                          candidate.isConnected
                            ? candidate.isReady
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                            : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {candidate.isConnected ? (candidate.isReady ? 'Ready' : 'Idle') : 'Offline'}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>

            {me && currentRoom.room.status === 'waiting' && (
              <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4"
              >
                <button
                  className={`w-full rounded-lg px-3 py-2 text-sm font-semibold text-white ${
                    me.isReady ? 'bg-slate-500' : 'bg-lagoon'
                  }`}
                  type="button"
                  onClick={() => setReady(roomId, !me.isReady)}
                  disabled={isRpsPicking}
                >
                  {me.isReady ? 'Bỏ Ready' : 'Ready'}
                </button>

                {isHost && (
                  <button
                    className="w-full rounded-lg bg-ember px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    type="button"
                    onClick={() => startRoom(roomId)}
                    disabled={!canStart}
                  >
                    Start game (oẳn tù tì)
                  </button>
                )}

                {isRpsPicking && (
                  <div className="space-y-3 rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-3">
                    <p className="text-sm font-semibold text-cyan-900">Oẳn tù tì chọn người đi trước</p>
                    <p className="text-xs text-cyan-800">
                      {currentRoom.preMatch.message ?? 'Cả hai người chơi chọn kéo, búa, bao. Khi đủ lựa chọn, hệ thống sẽ tự bắt đầu ván.'}
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {RPS_OPTIONS.map(([choice, label, iconSrc]) => (
                        <button
                          key={choice}
                          type="button"
                          className={`flex flex-col items-center justify-center gap-1 rounded-lg border px-2 py-2 text-sm font-semibold transition ${
                            myRpsChoice === choice
                              ? 'border-cyan-500 bg-cyan-500 text-white'
                              : 'border-cyan-200 bg-white text-cyan-900 hover:bg-cyan-100'
                          }`}
                          onClick={() => handleRpsChoice(choice)}
                          disabled={!canSubmitRpsChoice}
                        >
                          <img src={iconSrc} alt="" aria-hidden className="h-10 w-10 object-contain md:h-11 md:w-11" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                    <p className="text-xs font-medium text-cyan-900">
                      Lựa chọn của bạn: {myRpsChoice ? RPS_LABEL_BY_CHOICE[myRpsChoice] : 'Chưa chọn'}
                    </p>
                  </div>
                )}
              </motion.div>
            )}

            <AnimatePresence mode="wait">
              {showRpsResultAnimation && hasRpsRevealData && me && opponent && myRevealChoice && opponentRevealChoice && (
                <motion.div
                  key={`rps-result-${latestRpsResolution?.resolvedAt ?? 'none'}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24, ease: 'easeOut' }}
                  className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center px-4"
                >
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="absolute inset-0 bg-slate-900/28 backdrop-blur-[1.5px]"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 22, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.97 }}
                    transition={{ duration: 0.34, ease: 'easeOut' }}
                    className={`relative w-full max-w-md rounded-2xl border p-4 shadow-2xl ${
                      isTieResult
                        ? 'border-slate-300 bg-gradient-to-br from-slate-50 via-zinc-50 to-slate-100'
                        : 'border-amber-200 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50'
                    }`}
                  >
                    <p className={`text-[11px] font-bold uppercase tracking-[0.14em] ${isTieResult ? 'text-slate-700' : 'text-amber-700'}`}>
                      Kết quả oẳn tù tì
                    </p>
                    <div className="mt-3 grid grid-cols-2 gap-2.5">
                      <motion.div
                        initial={{ opacity: 0, x: -14 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.08, duration: 0.24 }}
                        className={`rounded-xl border px-3 py-2 ${
                          isTieResult
                            ? 'border-slate-300 bg-slate-50'
                            : isMeRpsWinner
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-slate-200 bg-white/90'
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-ink/70">Bạn</p>
                        <img
                          src={RPS_ICON_BY_CHOICE[myRevealChoice]}
                          alt=""
                          aria-hidden
                          className="mx-auto mt-1 h-12 w-12 object-contain"
                        />
                        <p className="mt-1 text-center text-sm font-bold text-ink">{RPS_LABEL_BY_CHOICE[myRevealChoice]}</p>
                      </motion.div>

                      <motion.div
                        initial={{ opacity: 0, x: 14 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: 0.14, duration: 0.24 }}
                        className={`rounded-xl border px-3 py-2 ${
                          isTieResult
                            ? 'border-slate-300 bg-slate-50'
                            : isOpponentRpsWinner
                              ? 'border-emerald-300 bg-emerald-50'
                              : 'border-slate-200 bg-white/90'
                        }`}
                      >
                        <p className="text-[11px] font-semibold text-ink/70">{opponent.displayName}</p>
                        <img
                          src={RPS_ICON_BY_CHOICE[opponentRevealChoice]}
                          alt=""
                          aria-hidden
                          className="mx-auto mt-1 h-12 w-12 object-contain"
                        />
                        <p className="mt-1 text-center text-sm font-bold text-ink">{RPS_LABEL_BY_CHOICE[opponentRevealChoice]}</p>
                      </motion.div>
                    </div>
                    <motion.p
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.22, duration: 0.22 }}
                      className={`mt-3 rounded-lg bg-white/75 px-2 py-1 text-center text-sm font-semibold ${
                        isTieResult ? 'text-slate-800' : 'text-amber-900'
                      }`}
                    >
                      {latestRpsResolution?.message ?? currentRoom.preMatch.message}
                    </motion.p>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {currentRoom.preMatch.status === 'revealed' && currentRoom.preMatch.message && !showRpsResultAnimation && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                {currentRoom.preMatch.message}
              </div>
            )}

            {me && isFinished && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-4">
                <h3 className="text-lg font-semibold">Chơi lại</h3>

                {canRequestRematch && (
                  <>
                    <button
                      className="w-full rounded-lg bg-lagoon px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={!allPlayersOnline}
                      onClick={() => sendRematch({ roomId, action: 'request' })}
                    >
                      Yêu cầu chơi lại
                    </button>
                    {!allPlayersOnline && <p className="text-xs text-amber-700">Cần đủ 2 người online để gửi yêu cầu chơi lại.</p>}
                  </>
                )}

                {hasRequestedRematch && (
                  <p className="rounded-lg bg-cyan-50 px-3 py-2 text-sm text-cyan-800">
                    Đã gửi yêu cầu chơi lại. Đang chờ đối thủ chấp thuận.
                  </p>
                )}

                {canAcceptRematch && (
                  <div className="space-y-2">
                    <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                      {rematchRequesterName} đang yêu cầu chơi lại.
                    </p>
                    <button
                      className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                      type="button"
                      disabled={!allPlayersOnline}
                      onClick={() => sendRematch({ roomId, action: 'accept' })}
                    >
                      Chấp thuận chơi lại
                    </button>
                    {!allPlayersOnline && <p className="text-xs text-amber-700">Cần đủ 2 người online để bắt đầu ván mới.</p>}
                  </div>
                )}
              </motion.div>
            )}
          </aside>

          <GameRenderer
            roomId={roomId}
            gameType={currentRoom.room.gameType}
            gameState={currentRoom.gameState}
            players={currentRoom.players}
            roomStatus={currentRoom.room.status}
            preMatchStatus={currentRoom.preMatch.status}
            onCopyRoomLink={() => void copyRoomLink()}
            onLeaveRoom={leaveAndGoHome}
          />
        </section>
      )}
    </main>
  );
}
