'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { DI_SAN_VIET_GAME_TYPE } from '@board-kit/game-di-san-viet';
import { O_AN_QUAN_GAME_TYPE } from '@board-kit/game-o-an-quan';
import { useRoomStore } from '../../store/useRoomStore';

const GAME_OPTIONS = [
  {
    value: DI_SAN_VIET_GAME_TYPE,
    label: 'Di Sản Việt (Hanamikoji style)'
  },
  {
    value: O_AN_QUAN_GAME_TYPE,
    label: 'Ô ăn quan'
  }
] as const;

export function LobbyPage() {
  const router = useRouter();
  const { roomState, player, createRoom, joinRoom, gameError, clearError, connect } = useRoomStore();

  const [displayName, setDisplayName] = useState(player.displayName);
  const [joinRoomId, setJoinRoomId] = useState('');
  const [selectedGameType, setSelectedGameType] = useState<(typeof GAME_OPTIONS)[number]['value']>(DI_SAN_VIET_GAME_TYPE);

  useEffect(() => {
    if (roomState?.room.id) {
      router.push(`/room/${roomState.room.id}`);
    }
  }, [roomState?.room.id, router]);

  const onCreateRoom = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    clearError();
    connect(displayName);
    createRoom({
      gameType: selectedGameType,
      maxPlayers: 2,
      config: {},
      displayName
    });
  };

  const onJoinRoom = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    clearError();
    if (!joinRoomId.trim()) {
      return;
    }

    connect(displayName);
    joinRoom({
      roomId: joinRoomId.trim(),
      displayName
    });
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-5xl flex-col justify-center px-5 py-10">
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="grid gap-5 rounded-3xl border border-white/70 bg-white/85 p-6 shadow-panel backdrop-blur md:grid-cols-2"
      >
        <div className="space-y-4">
          <p className="text-4xl font-extrabold uppercase tracking-[0.18em] text-lagoon md:text-5xl">
            Board Kit
          </p>
          <h1 className="text-[clamp(1.2rem,3.2vw,2rem)] font-bold leading-tight whitespace-nowrap">
            Nền tảng board game online
          </h1>
          <p className="text-sm font-medium text-ink/70">Author: Duyên Võ</p>
          <label className="block space-y-2">
            <span className="text-xs font-semibold uppercase tracking-[0.15em] text-ink/60">Tên hiển thị</span>
            <input
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none ring-lagoon/40 transition focus:ring"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Nhập tên của bạn"
              maxLength={30}
              required
            />
          </label>
          {gameError && <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-600">{gameError}</p>}
        </div>

        <div className="space-y-4">
          <form className="space-y-3 rounded-2xl border border-slate-200 p-4" onSubmit={onCreateRoom}>
            <h2 className="text-lg font-semibold">Tạo phòng mới</h2>
            <label className="block space-y-2">
              <span className="text-xs font-semibold uppercase tracking-[0.13em] text-ink/60">Chọn game</span>
              <select
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none ring-lagoon/40 transition focus:ring"
                value={selectedGameType}
                onChange={(event) =>
                  setSelectedGameType(event.target.value as (typeof GAME_OPTIONS)[number]['value'])
                }
              >
                {GAME_OPTIONS.map((gameOption) => (
                  <option key={gameOption.value} value={gameOption.value}>
                    {gameOption.label}
                  </option>
                ))}
              </select>
            </label>
            <p className="text-sm text-ink/70">Số người chơi: 2</p>
            <button
              className="w-full rounded-xl bg-lagoon px-4 py-2 text-sm font-semibold text-white transition hover:bg-lagoon/90"
              type="submit"
            >
              Tạo phòng và chờ người chơi
            </button>
          </form>

          <form className="space-y-3 rounded-2xl border border-slate-200 p-4" onSubmit={onJoinRoom}>
            <h2 className="text-lg font-semibold">Join bằng link / mã phòng</h2>
            <input
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none ring-lagoon/40 transition focus:ring"
              value={joinRoomId}
              onChange={(event) => setJoinRoomId(event.target.value)}
              placeholder="Ví dụ: a1b2c3d4"
            />
            <button
              className="w-full rounded-xl bg-ember px-4 py-2 text-sm font-semibold text-white transition hover:bg-ember/90"
              type="submit"
            >
              Join phòng
            </button>
          </form>
        </div>
      </motion.section>
    </main>
  );
}
