import { Module } from '@nestjs/common';
import { GamesModule } from '../games/games.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { RoomService } from './room.service';

@Module({
  imports: [GamesModule, InfrastructureModule],
  providers: [RoomService],
  exports: [RoomService]
})
export class RoomModule {}
