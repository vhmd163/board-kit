import { randomUUID } from 'node:crypto';
import { Inject, Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from '@nestjs/websockets';
import type {
  ClientToPlatformEvents,
  GameActionPayload,
  GameErrorPayload,
  PlatformToClientEvents,
  RoomCreatePayload,
  RoomJoinPayload,
  RoomLeavePayload,
  RoomRpsPayload,
  RoomRematchPayload,
  RoomReadyPayload,
  RoomStartPayload
} from '@board-kit/shared';
import { Server, Socket } from 'socket.io';
import { RoomService } from '../room/room.service';
import { SessionService } from '../session/session.service';

interface SocketData {
  playerId: string;
  displayName: string;
  roomId?: string;
}

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: false
  }
})
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  private server!: Server<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>;

  private readonly logger = new Logger(GameGateway.name);

  constructor(
    @Inject(RoomService) private readonly roomService: RoomService,
    @Inject(SessionService) private readonly sessionService: SessionService
  ) {}

  handleConnection(client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>): void {
    const playerId = this.getHandshakeString(client, 'playerId') ?? `guest-${randomUUID().slice(0, 8)}`;
    const displayName = this.getHandshakeString(client, 'displayName') ?? `Guest-${playerId.slice(-4)}`;

    client.data.playerId = playerId;
    client.data.displayName = displayName;
    this.sessionService.upsertSession(playerId, displayName, client.id);

    this.logger.log(`Client connected: socket=${client.id}, player=${playerId}`);
  }

  async handleDisconnect(
    client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>
  ): Promise<void> {
    this.sessionService.markDisconnected(client.data.playerId);

    if (client.data.roomId) {
      await this.roomService.disconnectPlayer(client.data.roomId, client.data.playerId);
      await this.broadcastRoomState(client.data.roomId);
    }

    this.logger.log(`Client disconnected: socket=${client.id}, player=${client.data.playerId}`);
  }

  @SubscribeMessage('room.create')
  async handleRoomCreate(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomCreatePayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      this.applyDisplayName(client, payload.displayName);

      const roomState = await this.roomService.createRoom({
        gameType: payload.gameType,
        maxPlayers: payload.maxPlayers,
        config: payload.config,
        host: {
          playerId: client.data.playerId,
          displayName: client.data.displayName
        }
      });

      await this.moveSocketToRoom(client, roomState.room.id);
      await this.broadcastRoomState(roomState.room.id);
    });
  }

  @SubscribeMessage('room.join')
  async handleRoomJoin(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomJoinPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      this.applyDisplayName(client, payload.displayName);

      await this.roomService.joinRoom(payload.roomId, {
        playerId: client.data.playerId,
        displayName: client.data.displayName
      });

      await this.moveSocketToRoom(client, payload.roomId);
      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('room.leave')
  async handleRoomLeave(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomLeavePayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      await this.roomService.leaveRoom(payload.roomId, client.data.playerId);
      client.leave(this.roomChannel(payload.roomId));
      client.data.roomId = undefined;
      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('room.ready')
  async handleRoomReady(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomReadyPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      await this.roomService.setReady(payload.roomId, client.data.playerId, payload.isReady);
      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('room.start')
  async handleRoomStart(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomStartPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      await this.roomService.startGame(payload.roomId, client.data.playerId);
      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('room.rematch')
  async handleRoomRematch(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomRematchPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      if (payload.action === 'request') {
        await this.roomService.requestRematch(payload.roomId, client.data.playerId);
      } else {
        await this.roomService.acceptRematch(payload.roomId, client.data.playerId);
      }

      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('room.rps')
  async handleRoomRps(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: RoomRpsPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      await this.roomService.submitRpsChoice(payload.roomId, client.data.playerId, payload.choice);
      await this.broadcastRoomState(payload.roomId);
    });
  }

  @SubscribeMessage('game.action')
  async handleGameAction(
    @ConnectedSocket() client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    @MessageBody() payload: GameActionPayload
  ): Promise<void> {
    await this.runWithError(client, async () => {
      await this.roomService.applyGameAction(payload.roomId, client.data.playerId, payload.action);
      await this.broadcastRoomState(payload.roomId);
    });
  }

  private async broadcastRoomState(roomId: string): Promise<void> {
    const sockets = await this.server.in(this.roomChannel(roomId)).fetchSockets();

    for (const socket of sockets) {
      const roomState = await this.roomService.getRoomState(roomId, socket.data.playerId);
      socket.emit('room.state', roomState);
      socket.emit('game.state', roomState.gameState);
      if (roomState.room.status === 'finished') {
        socket.emit('game.finished', roomState.gameState);
      }
    }
  }

  private async moveSocketToRoom(
    socket: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    roomId: string
  ): Promise<void> {
    if (socket.data.roomId) {
      socket.leave(this.roomChannel(socket.data.roomId));
    }

    socket.join(this.roomChannel(roomId));
    socket.data.roomId = roomId;
  }

  private async runWithError(
    client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    fn: () => Promise<void>
  ): Promise<void> {
    try {
      await fn();
    } catch (error) {
      const payload: GameErrorPayload = {
        message: (error as Error).message,
        code: 'REQUEST_FAILED'
      };
      client.emit('game.error', payload);
    }
  }

  private roomChannel(roomId: string): string {
    return `room:${roomId}`;
  }

  private applyDisplayName(
    client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    displayName: string
  ): void {
    if (!displayName?.trim()) {
      return;
    }

    client.data.displayName = displayName.trim();
    this.sessionService.upsertSession(client.data.playerId, client.data.displayName, client.id);
  }

  private getHandshakeString(
    client: Socket<ClientToPlatformEvents, PlatformToClientEvents, Record<string, never>, SocketData>,
    key: string
  ): string | undefined {
    const queryValue = client.handshake.query[key];
    if (typeof queryValue === 'string' && queryValue.trim().length > 0) {
      return queryValue;
    }

    const authRecord = client.handshake.auth as Record<string, unknown>;
    const authValue = authRecord[key];
    if (typeof authValue === 'string' && authValue.trim().length > 0) {
      return authValue;
    }

    return undefined;
  }
}
