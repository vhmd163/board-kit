import type { GameEngine, GameEngineFactory } from './engine';

export class GameRegistry {
  private readonly factories = new Map<string, GameEngineFactory>();

  register(gameType: string, factory: GameEngineFactory): void {
    this.factories.set(gameType, factory);
  }

  createEngine(gameType: string): GameEngine {
    const factory = this.factories.get(gameType);
    if (!factory) {
      throw new Error(`Game engine \"${gameType}\" is not registered.`);
    }

    return factory();
  }

  has(gameType: string): boolean {
    return this.factories.has(gameType);
  }

  listGameTypes(): string[] {
    return [...this.factories.keys()];
  }
}
