import { Module } from '@nestjs/common';
import { GameRegistryService } from './game-registry.service';

@Module({
  providers: [GameRegistryService],
  exports: [GameRegistryService]
})
export class GamesModule {}
