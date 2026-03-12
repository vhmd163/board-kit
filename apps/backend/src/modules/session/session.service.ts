import { Injectable } from '@nestjs/common';

interface PlayerSession {
  playerId: string;
  displayName: string;
  socketId: string;
  isConnected: boolean;
  lastSeenAt: string;
}

@Injectable()
export class SessionService {
  private readonly sessions = new Map<string, PlayerSession>();

  upsertSession(playerId: string, displayName: string, socketId: string): void {
    this.sessions.set(playerId, {
      playerId,
      displayName,
      socketId,
      isConnected: true,
      lastSeenAt: new Date().toISOString()
    });
  }

  markDisconnected(playerId: string): void {
    const session = this.sessions.get(playerId);
    if (!session) {
      return;
    }

    session.isConnected = false;
    session.lastSeenAt = new Date().toISOString();
  }

  getSession(playerId: string): PlayerSession | undefined {
    return this.sessions.get(playerId);
  }
}
