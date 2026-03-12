import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const port = Number(process.env.BACKEND_PORT ?? 36732);
  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  const isWildcardCors = !corsOrigin || corsOrigin === '*';

  app.enableCors({
    origin: isWildcardCors ? true : corsOrigin.split(',').map((origin) => origin.trim()),
    credentials: !isWildcardCors
  });

  await app.listen(port);
  Logger.log(`Backend is running on http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
