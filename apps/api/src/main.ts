import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { isHostedEnvironment } from '@hunchlabs/config';

import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import { loadApiEnv } from './config/api-config.module';

async function bootstrap(): Promise<void> {
  const env = loadApiEnv();
  // ADR-002: standard Node HTTP adapter (@nestjs/platform-express).
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forEnv(env), {
    rawBody: true, // signature verification on payment/provider webhooks
  });
  // Cloud Run / load balancer in front: trust one proxy hop for request.ip.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  configureApp(app, env);

  if (env.SWAGGER_ENABLED ?? !isHostedEnvironment(env)) {
    const openApiConfig = new DocumentBuilder()
      .setTitle('HunchLabs API')
      .setDescription('India-first all-or-nothing pre-order platform API (/v1)')
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('v1/docs', app, SwaggerModule.createDocument(app, openApiConfig));
  }

  await app.listen(env.PORT);
}

void bootstrap();
