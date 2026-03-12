import { Injectable } from '@nestjs/common';
import { GameRegistry, type GameEngine } from '@board-kit/game-core';
import { DI_SAN_VIET_GAME_TYPE, DiSanVietEngine } from '@board-kit/game-di-san-viet';
import { O_AN_QUAN_GAME_TYPE, OAnQuanEngine } from '@board-kit/game-o-an-quan';

@Injectable()
export class GameRegistryService {
  private readonly registry = new GameRegistry();

  constructor() {
    this.registry.register(O_AN_QUAN_GAME_TYPE, () => new OAnQuanEngine());
    this.registry.register(DI_SAN_VIET_GAME_TYPE, () => new DiSanVietEngine());
  }

  createEngine(gameType: string): GameEngine {
    return this.registry.createEngine(gameType);
  }

  listGameTypes(): string[] {
    return this.registry.listGameTypes();
  }
}
