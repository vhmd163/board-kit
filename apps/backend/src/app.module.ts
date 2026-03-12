import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { join } from 'node:path';
import { GamesModule } from './modules/games/games.module';
import { InfrastructureModule } from './modules/infrastructure/infrastructure.module';
import { RoomModule } from './modules/room/room.module';
import { SessionModule } from './modules/session/session.module';
import { WebsocketModule } from './modules/websocket/websocket.module';
import { HealthController } from './health.controller';

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [join(process.cwd(), '.env'), join(process.cwd(), '../../.env')]
    }),
    InfrastructureModule,
    GamesModule,
    SessionModule,
    RoomModule,
    WebsocketModule
  ]
})
export class AppModule {}
