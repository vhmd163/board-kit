import { Inject, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Room, RoomPlayer, RoomPreMatchState, RoomRpsChoice, RoomStatePayload } from '@board-kit/shared';
import { GameRegistryService } from '../games/game-registry.service';
import { PostgresService } from '../infrastructure/postgres.service';
import { RedisService } from '../infrastructure/redis.service';
import type { CreateRoomInput, PlayerIdentity, RoomPreMatchRuntimeState, RoomRuntime } from './room.types';

const RPS_WIN_MAP: Record<RoomRpsChoice, RoomRpsChoice> = {
  rock: 'scissors',
  paper: 'rock',
  scissors: 'paper'
};

@Injectable()
export class RoomService {
  private readonly runtimes = new Map<string, RoomRuntime>();

  constructor(
    @Inject(GameRegistryService) private readonly gameRegistry: GameRegistryService,
    @Inject(RedisService) private readonly redisService: RedisService,
    @Inject(PostgresService) private readonly postgresService: PostgresService
  ) {}

  async createRoom(input: CreateRoomInput): Promise<RoomStatePayload> {
    const roomId = this.generateRoomId();
    const maxPlayers = Math.max(2, input.maxPlayers ?? 2);

    const room: Room = {
      id: roomId,
      gameType: input.gameType,
      status: 'waiting',
      hostId: input.host.playerId,
      maxPlayers,
      config: input.config ?? {},
      createdAt: new Date().toISOString()
    };

    const hostPlayer: RoomPlayer = {
      roomId,
      playerId: input.host.playerId,
      seatIndex: 0,
      displayName: input.host.displayName,
      isReady: false,
      isConnected: true
    };

    const runtime: RoomRuntime = {
      room,
      players: [hostPlayer],
      engine: this.gameRegistry.createEngine(room.gameType),
      gameState: null,
      rematch: {
        requestedByPlayerId: null,
        requestedAt: null
      },
      preMatch: this.createEmptyPreMatchState()
    };

    this.runtimes.set(roomId, runtime);
    await this.persistRuntime(runtime);

    return this.buildRoomState(runtime, input.host.playerId);
  }

  async joinRoom(roomId: string, identity: PlayerIdentity): Promise<RoomStatePayload> {
    const runtime = this.getRuntimeOrThrow(roomId);
    const existingPlayer = runtime.players.find((player) => player.playerId === identity.playerId);

    if (existingPlayer) {
      existingPlayer.displayName = identity.displayName;
      existingPlayer.isConnected = true;
      await this.persistRuntime(runtime);
      return this.buildRoomState(runtime, identity.playerId);
    }

    if (runtime.room.status !== 'waiting') {
      throw new Error('Room is already in game.');
    }

    if (runtime.players.length >= runtime.room.maxPlayers) {
      throw new Error('Room is full.');
    }

    runtime.players.push({
      roomId,
      playerId: identity.playerId,
      seatIndex: this.findNextSeat(runtime.players, runtime.room.maxPlayers),
      displayName: identity.displayName,
      isReady: false,
      isConnected: true
    });

    this.resetPreMatch(runtime);
    await this.persistRuntime(runtime);
    return this.buildRoomState(runtime, identity.playerId);
  }

  async leaveRoom(roomId: string, playerId: string): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    const player = runtime.players.find((candidate) => candidate.playerId === playerId);
    if (!player) {
      return;
    }

    if (runtime.room.status === 'waiting') {
      runtime.players = runtime.players.filter((candidate) => candidate.playerId !== playerId);
      if (runtime.players.length === 0) {
        this.runtimes.delete(roomId);
        return;
      }

      if (runtime.room.hostId === playerId) {
        runtime.room.hostId = runtime.players[0].playerId;
      }

      if (runtime.preMatch.status !== 'idle') {
        this.resetPreMatch(runtime, 'Đã hủy oẳn tù tì vì có người rời phòng.');
      }
    } else {
      player.isConnected = false;
    }

    if (runtime.rematch.requestedByPlayerId === playerId) {
      runtime.rematch.requestedByPlayerId = null;
      runtime.rematch.requestedAt = null;
    }

    await this.persistRuntime(runtime);
  }

  async disconnectPlayer(roomId: string, playerId: string): Promise<void> {
    const runtime = this.runtimes.get(roomId);
    if (!runtime) {
      return;
    }

    const player = runtime.players.find((candidate) => candidate.playerId === playerId);
    if (!player) {
      return;
    }

    player.isConnected = false;

    if (runtime.rematch.requestedByPlayerId === playerId) {
      runtime.rematch.requestedByPlayerId = null;
      runtime.rematch.requestedAt = null;
    }

    if (runtime.room.status === 'waiting' && runtime.preMatch.status === 'picking') {
      this.resetPreMatch(runtime, 'Đã hủy oẳn tù tì vì có người mất kết nối.');
    }

    await this.persistRuntime(runtime);
  }

  async setReady(roomId: string, playerId: string, isReady: boolean): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    if (runtime.room.status !== 'waiting') {
      throw new Error('Cannot change readiness after game start.');
    }

    if (runtime.preMatch.status === 'picking') {
      throw new Error('Đang oẳn tù tì, không thể đổi trạng thái ready.');
    }

    const player = runtime.players.find((candidate) => candidate.playerId === playerId);
    if (!player) {
      throw new Error('Player is not in this room.');
    }

    player.isReady = isReady;
    await this.persistRuntime(runtime);
  }

  async startGame(roomId: string, hostId: string): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    if (runtime.room.hostId !== hostId) {
      throw new Error('Only host can start the game.');
    }

    if (runtime.preMatch.status === 'picking') {
      throw new Error('Đang oẳn tù tì để chọn người đi trước.');
    }

    this.assertCanStartMatch(runtime);

    runtime.gameState = null;
    runtime.rematch.requestedByPlayerId = null;
    runtime.rematch.requestedAt = null;
    this.startPreMatch(runtime, 'Oẳn tù tì để chọn người đi trước.');

    await this.persistRuntime(runtime);
  }

  async submitRpsChoice(roomId: string, playerId: string, choice: RoomRpsChoice): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    if (runtime.room.status !== 'waiting') {
      throw new Error('Ván đã bắt đầu.');
    }

    if (runtime.preMatch.status !== 'picking') {
      throw new Error('Chưa bắt đầu oẳn tù tì. Hãy bấm Start game trước.');
    }

    const player = runtime.players.find((candidate) => candidate.playerId === playerId);
    if (!player) {
      throw new Error('Player is not in this room.');
    }

    if (!player.isConnected) {
      throw new Error('Bạn đang offline, không thể oẳn tù tì.');
    }

    if (runtime.preMatch.choicesByPlayerId[playerId]) {
      await this.persistRuntime(runtime);
      return;
    }

    runtime.preMatch.choicesByPlayerId[playerId] = choice;

    const orderedPlayers = [...runtime.players].sort((a, b) => a.seatIndex - b.seatIndex);
    const hasAllChoices = orderedPlayers.every((orderedPlayer) => !!runtime.preMatch.choicesByPlayerId[orderedPlayer.playerId]);

    if (!hasAllChoices) {
      await this.persistRuntime(runtime);
      return;
    }

    const firstPlayerChoice = runtime.preMatch.choicesByPlayerId[orderedPlayers[0].playerId] as RoomRpsChoice;
    const secondPlayerChoice = runtime.preMatch.choicesByPlayerId[orderedPlayers[1].playerId] as RoomRpsChoice;
    const winnerSeatIndex = this.resolveRpsWinnerSeat(firstPlayerChoice, secondPlayerChoice);
    const resolvedChoicesByPlayerId = {
      [orderedPlayers[0].playerId]: firstPlayerChoice,
      [orderedPlayers[1].playerId]: secondPlayerChoice
    } satisfies Record<string, RoomRpsChoice>;
    const resolvedAt = new Date().toISOString();

    if (winnerSeatIndex === null) {
      runtime.preMatch.lastResolution = {
        round: runtime.preMatch.round,
        resolvedAt,
        choicesByPlayerId: resolvedChoicesByPlayerId,
        winnerPlayerId: null,
        message: 'Hòa tay, oẳn tù tì lại để chọn người đi trước.'
      };
      runtime.preMatch.round += 1;
      runtime.preMatch.startedAt = resolvedAt;
      runtime.preMatch.choicesByPlayerId = {};
      runtime.preMatch.winnerPlayerId = null;
      runtime.preMatch.starterPlayerId = null;
      runtime.preMatch.message = 'Hòa tay, oẳn tù tì lại để chọn người đi trước.';
      await this.persistRuntime(runtime);
      return;
    }

    const winnerPlayer = orderedPlayers[winnerSeatIndex];
    runtime.preMatch.status = 'revealed';
    runtime.preMatch.winnerPlayerId = winnerPlayer.playerId;
    runtime.preMatch.starterPlayerId = winnerPlayer.playerId;
    runtime.preMatch.message = `${winnerPlayer.displayName} thắng oẳn tù tì và được đi trước.`;
    runtime.preMatch.lastResolution = {
      round: runtime.preMatch.round,
      resolvedAt,
      choicesByPlayerId: resolvedChoicesByPlayerId,
      winnerPlayerId: winnerPlayer.playerId,
      message: runtime.preMatch.message
    };
    this.startPlayingMatch(runtime, winnerPlayer.playerId);

    await this.persistRuntime(runtime);
  }

  async applyGameAction(roomId: string, playerId: string, action: unknown): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    if (!runtime.gameState) {
      throw new Error('Game has not started yet.');
    }

    if (!runtime.engine.validateAction(runtime.gameState, action, playerId)) {
      throw new Error('Invalid action for current game state.');
    }

    runtime.gameState = runtime.engine.applyAction(runtime.gameState, action, playerId);
    runtime.room.status = runtime.engine.getGameStatus(runtime.gameState);

    if (runtime.room.status === 'finished') {
      runtime.rematch.requestedByPlayerId = null;
      runtime.rematch.requestedAt = null;
      const finalState = runtime.gameState as { winnerId?: string };
      await this.postgresService.saveMatchHistory({
        roomId: runtime.room.id,
        gameType: runtime.room.gameType,
        winnerId: finalState.winnerId,
        finalState: runtime.gameState
      });
    }

    await this.persistRuntime(runtime);
  }

  async requestRematch(roomId: string, playerId: string): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    this.assertCanHandleRematch(runtime);

    const player = runtime.players.find((candidate) => candidate.playerId === playerId);
    if (!player) {
      throw new Error('Player is not in this room.');
    }

    if (runtime.rematch.requestedByPlayerId === playerId) {
      return;
    }

    if (runtime.rematch.requestedByPlayerId && runtime.rematch.requestedByPlayerId !== playerId) {
      throw new Error('Đối thủ đã gửi yêu cầu chơi lại. Hãy chấp thuận để bắt đầu ván mới.');
    }

    runtime.rematch.requestedByPlayerId = playerId;
    runtime.rematch.requestedAt = new Date().toISOString();
    await this.persistRuntime(runtime);
  }

  async acceptRematch(roomId: string, playerId: string): Promise<void> {
    const runtime = this.getRuntimeOrThrow(roomId);
    this.assertCanHandleRematch(runtime);

    const requesterId = runtime.rematch.requestedByPlayerId;
    if (!requesterId) {
      throw new Error('Chưa có yêu cầu chơi lại.');
    }

    if (requesterId === playerId) {
      throw new Error('Bạn đã gửi yêu cầu chơi lại. Hãy chờ đối thủ chấp thuận.');
    }

    if (!runtime.players.some((player) => player.playerId === playerId)) {
      throw new Error('Player is not in this room.');
    }

    if (!runtime.players.every((player) => player.isConnected)) {
      throw new Error('Cả hai người chơi phải online để bắt đầu lại.');
    }

    runtime.room.status = 'waiting';
    runtime.gameState = null;
    runtime.rematch.requestedByPlayerId = null;
    runtime.rematch.requestedAt = null;
    runtime.players = runtime.players.map((player) => ({ ...player, isReady: false }));
    this.startPreMatch(runtime, 'Chơi lại: oẳn tù tì để chọn người đi trước.');

    await this.persistRuntime(runtime);
  }

  async getRoomState(roomId: string, viewerId: string): Promise<RoomStatePayload> {
    const runtime = this.getRuntimeOrThrow(roomId);
    return this.buildRoomState(runtime, viewerId);
  }

  private buildRoomState(runtime: RoomRuntime, viewerId: string): RoomStatePayload {
    const gameState = runtime.gameState ? runtime.engine.getPublicState(runtime.gameState, viewerId) : null;

    return {
      room: { ...runtime.room },
      players: runtime.players.map((player) => ({ ...player })),
      gameState,
      rematch: { ...runtime.rematch },
      preMatch: this.buildPublicPreMatchState(runtime, viewerId)
    };
  }

  private buildPublicPreMatchState(runtime: RoomRuntime, viewerId: string): RoomPreMatchState {
    const myChoice = runtime.preMatch.choicesByPlayerId[viewerId] ?? null;
    const choicesByPlayerId =
      runtime.preMatch.status === 'revealed'
        ? { ...runtime.preMatch.choicesByPlayerId }
        : myChoice
          ? { [viewerId]: myChoice }
          : {};

    return {
      status: runtime.preMatch.status,
      round: runtime.preMatch.round,
      startedAt: runtime.preMatch.startedAt,
      myChoice,
      submittedPlayerIds: Object.keys(runtime.preMatch.choicesByPlayerId),
      choicesByPlayerId,
      starterPlayerId: runtime.preMatch.starterPlayerId,
      winnerPlayerId: runtime.preMatch.winnerPlayerId,
      message: runtime.preMatch.message,
      lastResolution: runtime.preMatch.lastResolution
        ? {
            round: runtime.preMatch.lastResolution.round,
            resolvedAt: runtime.preMatch.lastResolution.resolvedAt,
            choicesByPlayerId: { ...runtime.preMatch.lastResolution.choicesByPlayerId },
            winnerPlayerId: runtime.preMatch.lastResolution.winnerPlayerId,
            message: runtime.preMatch.lastResolution.message
          }
        : null
    };
  }

  private getRuntimeOrThrow(roomId: string): RoomRuntime {
    const runtime = this.runtimes.get(roomId);
    if (!runtime) {
      throw new Error('Room not found.');
    }

    return runtime;
  }

  private async persistRuntime(runtime: RoomRuntime): Promise<void> {
    await this.postgresService.saveRoomMetadata(runtime.room);
    await this.redisService.setJson(this.runtimeKey(runtime.room.id), {
      room: runtime.room,
      players: runtime.players,
      gameState: runtime.gameState,
      rematch: runtime.rematch,
      preMatch: runtime.preMatch
    });
  }

  private assertCanHandleRematch(runtime: RoomRuntime): void {
    if (runtime.room.status !== 'finished') {
      throw new Error('Chỉ có thể chơi lại khi ván hiện tại đã kết thúc.');
    }

    if (runtime.players.length < 2) {
      throw new Error('Cần đủ 2 người chơi để chơi lại.');
    }
  }

  private assertCanStartMatch(runtime: RoomRuntime): void {
    if (runtime.room.status !== 'waiting') {
      throw new Error('Room has already started.');
    }

    if (runtime.players.length < 2) {
      throw new Error('Need at least 2 players to start.');
    }

    const connectedPlayers = runtime.players.filter((player) => player.isConnected);
    if (connectedPlayers.length !== runtime.players.length) {
      throw new Error('All players must be connected before starting.');
    }

    if (!runtime.players.every((player) => player.isReady || player.playerId === runtime.room.hostId)) {
      throw new Error('All players must be ready.');
    }
  }

  private createEmptyPreMatchState(): RoomPreMatchRuntimeState {
    return {
      status: 'idle',
      round: 0,
      startedAt: null,
      choicesByPlayerId: {},
      starterPlayerId: null,
      winnerPlayerId: null,
      message: null,
      lastResolution: null
    };
  }

  private startPreMatch(runtime: RoomRuntime, message: string): void {
    runtime.preMatch = {
      status: 'picking',
      round: 1,
      startedAt: new Date().toISOString(),
      choicesByPlayerId: {},
      starterPlayerId: null,
      winnerPlayerId: null,
      message,
      lastResolution: null
    };
  }

  private resetPreMatch(runtime: RoomRuntime, message?: string): void {
    runtime.preMatch = {
      status: 'idle',
      round: 0,
      startedAt: null,
      choicesByPlayerId: {},
      starterPlayerId: null,
      winnerPlayerId: null,
      message: message ?? null,
      lastResolution: null
    };
  }

  private startPlayingMatch(runtime: RoomRuntime, startingPlayerId: string): void {
    const orderedPlayers = [...runtime.players].sort((a, b) => a.seatIndex - b.seatIndex);
    const initialConfig: Record<string, unknown> = {
      ...runtime.room.config,
      startingPlayerId
    };

    runtime.gameState = runtime.engine.createInitialState(initialConfig, orderedPlayers);
    runtime.room.status = 'playing';
    runtime.rematch.requestedByPlayerId = null;
    runtime.rematch.requestedAt = null;
  }

  private resolveRpsWinnerSeat(firstPlayerChoice: RoomRpsChoice, secondPlayerChoice: RoomRpsChoice): 0 | 1 | null {
    if (firstPlayerChoice === secondPlayerChoice) {
      return null;
    }

    if (RPS_WIN_MAP[firstPlayerChoice] === secondPlayerChoice) {
      return 0;
    }

    return 1;
  }

  private runtimeKey(roomId: string): string {
    return `room:${roomId}:runtime`;
  }

  private findNextSeat(players: RoomPlayer[], maxPlayers: number): number {
    for (let seatIndex = 0; seatIndex < maxPlayers; seatIndex += 1) {
      if (!players.some((player) => player.seatIndex === seatIndex)) {
        return seatIndex;
      }
    }

    throw new Error('Cannot assign seat because room is full.');
  }

  private generateRoomId(): string {
    return randomBytes(4).toString('hex');
  }
}
