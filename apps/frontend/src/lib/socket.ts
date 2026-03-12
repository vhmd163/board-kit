import { io, type Socket } from 'socket.io-client';
import type { ClientToPlatformEvents, PlatformToClientEvents } from '@board-kit/shared';

export type BoardKitSocket = Socket<PlatformToClientEvents, ClientToPlatformEvents>;

export function createSocket(playerId: string, displayName: string): BoardKitSocket {
  const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:36732';

  return io(socketUrl, {
    transports: ['websocket'],
    query: {
      playerId,
      displayName
    }
  });
}
