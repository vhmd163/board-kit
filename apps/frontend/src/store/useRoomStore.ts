'use client';

import { create } from 'zustand';
import type { ClientToPlatformEvents, GameActionPayload, RoomRematchPayload, RoomRpsPayload, RoomStatePayload } from '@board-kit/shared';
import { createSocket, type BoardKitSocket } from '../lib/socket';
import { loadOrCreatePlayer, persistDisplayName, type LocalPlayerIdentity } from '../lib/player';

interface RoomStoreState {
  socket: BoardKitSocket | null;
  isConnected: boolean;
  player: LocalPlayerIdentity;
  roomState: RoomStatePayload | null;
  gameError: string | null;
  connect: (displayName?: string) => void;
  createRoom: (input: {
    gameType: string;
    maxPlayers?: number;
    config?: Record<string, unknown>;
    displayName: string;
  }) => void;
  joinRoom: (input: { roomId: string; displayName: string }) => void;
  leaveRoom: (roomId: string) => void;
  setReady: (roomId: string, isReady: boolean) => void;
  startRoom: (roomId: string) => void;
  sendRematch: (payload: RoomRematchPayload) => void;
  sendRpsChoice: (payload: RoomRpsPayload) => void;
  sendGameAction: (payload: GameActionPayload) => void;
  clearError: () => void;
}

function emitWhenConnected<TEvent extends keyof ClientToPlatformEvents>(
  socket: BoardKitSocket,
  setState: (patch: Partial<RoomStoreState>) => void,
  event: TEvent,
  payload: Parameters<ClientToPlatformEvents[TEvent]>[0]
): void {
  if (socket.connected) {
    (socket.emit as (...args: unknown[]) => void)(event, payload);
    return;
  }

  const timeoutId = window.setTimeout(() => {
    if (!socket.connected) {
      setState({
        gameError:
          'Không kết nối được backend. Hãy kiểm tra backend đang chạy và NEXT_PUBLIC_SOCKET_URL trỏ đúng server.'
      });
    }
  }, 2500);

  socket.once('connect', () => {
    window.clearTimeout(timeoutId);
    (socket.emit as (...args: unknown[]) => void)(event, payload);
  });

  socket.connect();
}

export const useRoomStore = create<RoomStoreState>((set, get) => ({
  socket: null,
  isConnected: false,
  player: loadOrCreatePlayer(),
  roomState: null,
  gameError: null,
  connect: (displayName) => {
    const updatedPlayer = displayName ? persistDisplayName(displayName) : loadOrCreatePlayer();
    const currentSocket = get().socket;

    if (currentSocket) {
      set({ player: updatedPlayer });
      if (!currentSocket.connected) {
        currentSocket.connect();
      }
      return;
    }

    const socket = createSocket(updatedPlayer.playerId, updatedPlayer.displayName);

    socket.on('connect', () => {
      set({ isConnected: true, gameError: null });
    });

    socket.on('disconnect', () => {
      set({ isConnected: false });
    });

    socket.on('connect_error', (error) => {
      set({
        isConnected: false,
        gameError: `Không thể kết nối backend: ${error.message}`
      });
    });

    socket.on('room.state', (roomState) => {
      set({ roomState, gameError: null });
    });

    socket.on('game.error', (error) => {
      set({ gameError: error.message });
    });

    socket.on('game.finished', () => {
      // final board state is already pushed by room.state
    });

    set({ socket, player: updatedPlayer });
  },
  createRoom: ({ gameType, maxPlayers, config, displayName }) => {
    const { socket, connect } = get();
    if (!socket) {
      connect(displayName);
      window.setTimeout(() => {
        get().createRoom({ gameType, maxPlayers, config, displayName });
      }, 80);
      return;
    }

    emitWhenConnected(socket, set, 'room.create', {
      gameType,
      maxPlayers,
      config,
      displayName
    });
  },
  joinRoom: ({ roomId, displayName }) => {
    const { socket, connect } = get();
    if (!socket) {
      connect(displayName);
      window.setTimeout(() => {
        get().joinRoom({ roomId, displayName });
      }, 80);
      return;
    }

    emitWhenConnected(socket, set, 'room.join', {
      roomId,
      displayName
    });
  },
  leaveRoom: (roomId) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('room.leave', { roomId });
    set({ roomState: null });
  },
  setReady: (roomId, isReady) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('room.ready', { roomId, isReady });
  },
  startRoom: (roomId) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('room.start', { roomId });
  },
  sendRematch: (payload) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('room.rematch', payload);
  },
  sendRpsChoice: (payload) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('room.rps', payload);
  },
  sendGameAction: (payload) => {
    const socket = get().socket;
    if (!socket) {
      return;
    }

    socket.emit('game.action', payload);
  },
  clearError: () => set({ gameError: null })
}));
