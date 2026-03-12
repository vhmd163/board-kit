'use client';

import dynamic from 'next/dynamic';
import type { RoomPlayer, RoomStatus } from '@board-kit/shared';
import { DI_SAN_VIET_GAME_TYPE, type DiSanVietAction, type DiSanVietPublicState } from '@board-kit/game-di-san-viet';
import { O_AN_QUAN_GAME_TYPE, type OAnQuanAction, type OAnQuanPublicState } from '@board-kit/game-o-an-quan';
import { useRoomStore } from '../../store/useRoomStore';

const OAnQuanTable = dynamic(
  () => import('../games/o-an-quan/OAnQuanTable').then((module) => module.OAnQuanTable),
  {
    ssr: false,
    loading: () => <div className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-sm">Đang tải game UI...</div>
  }
);

const DiSanVietTable = dynamic(
  () => import('../games/di-san-viet/DiSanVietTable').then((module) => module.DiSanVietTable),
  {
    ssr: false,
    loading: () => <div className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-sm">Đang tải game UI...</div>
  }
);

interface GameRendererProps {
  roomId: string;
  gameType: string;
  gameState: unknown | null;
  players: RoomPlayer[];
  roomStatus: RoomStatus;
  preMatchStatus: 'idle' | 'picking' | 'revealed';
  onCopyRoomLink?: () => void;
  onLeaveRoom?: () => void;
}

export function GameRenderer({
  roomId,
  gameType,
  gameState,
  players,
  roomStatus,
  preMatchStatus,
  onCopyRoomLink,
  onLeaveRoom
}: GameRendererProps) {
  const sendGameAction = useRoomStore((state) => state.sendGameAction);

  if (gameType === DI_SAN_VIET_GAME_TYPE) {
    if (!gameState) {
      return (
        <section className="relative h-full w-full overflow-hidden rounded-2xl border border-amber-200/20 bg-[#0f172a] shadow-[0_26px_55px_rgba(2,6,23,0.52)]">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_12%,rgba(251,191,36,0.14),transparent_36%),radial-gradient(circle_at_85%_18%,rgba(56,189,248,0.14),transparent_35%),linear-gradient(160deg,#0b1223,#101b33_42%,#16223d)]" />
          <div className="pointer-events-none absolute inset-0 opacity-30 [background:linear-gradient(90deg,transparent_0,transparent_48%,rgba(255,255,255,0.05)_50%,transparent_52%,transparent_100%)] [background-size:24px_24px]" />
          <div className="relative flex h-full items-center justify-center px-4 text-center">
            <p className="rounded-xl border border-cyan-100/20 bg-slate-950/40 px-4 py-3 text-sm text-cyan-100">
              {roomStatus === 'waiting' && preMatchStatus === 'picking'
                ? 'Đang oẳn tù tì để chọn người đi trước...'
                : 'Đang chờ host bấm Start game.'}
            </p>
          </div>
        </section>
      );
    }

    return (
      <DiSanVietTable
        roomId={roomId}
        roomStatus={roomStatus}
        state={gameState as DiSanVietPublicState}
        players={players}
        onCopyRoomLink={onCopyRoomLink}
        onLeaveRoom={onLeaveRoom}
        onAction={(action: DiSanVietAction) => sendGameAction({ roomId, action })}
      />
    );
  }

  if (gameType === O_AN_QUAN_GAME_TYPE) {
    if (!gameState) {
      if (roomStatus === 'waiting' && preMatchStatus === 'picking') {
        return (
          <div className="rounded-2xl border border-cyan-200 bg-cyan-50/90 p-5 text-sm">
            Đang oẳn tù tì để chọn người đi trước...
          </div>
        );
      }

      return <div className="rounded-2xl border border-slate-200 bg-white/80 p-5 text-sm">Đang chờ host bấm Start game.</div>;
    }

    return (
      <OAnQuanTable
        roomId={roomId}
        state={gameState as OAnQuanPublicState}
        players={players}
        onAction={(action: OAnQuanAction) => sendGameAction({ roomId, action })}
      />
    );
  }

  return <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm">Game chưa được hỗ trợ.</div>;
}
