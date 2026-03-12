import { Module } from '@nestjs/common';
import { PostgresService } from './postgres.service';
import { RedisService } from './redis.service';

@Module({
  providers: [RedisService, PostgresService],
  exports: [RedisService, PostgresService]
})
export class InfrastructureModule {}
