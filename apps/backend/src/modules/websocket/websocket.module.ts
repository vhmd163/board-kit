import { Module } from '@nestjs/common';
import { RoomModule } from '../room/room.module';
import { SessionModule } from '../session/session.module';
import { GameGateway } from './game.gateway';

@Module({
  imports: [RoomModule, SessionModule],
  providers: [GameGateway]
})
export class WebsocketModule {}
