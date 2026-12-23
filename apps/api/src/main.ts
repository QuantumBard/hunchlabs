import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { HttpExceptionEnvelopeFilter } from './common/filters/http-exception.filter';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';

async function bootstrap(): Promise<void> {
  // ADR-002: Standard Node HTTP adapter (@nestjs/platform-express) by default.
  const app = await NestFactory.create(AppModule, {
    rawBody: true, // Required for signature verification on payment/provider webhooks
  });

  app.setGlobalPrefix('v1');
  app.enableShutdownHooks();

  app.useGlobalInterceptors(new RequestIdInterceptor());
  app.useGlobalFilters(new HttpExceptionEnvelopeFilter());

  const allowedOrigins = (process.env.APP_BASE_URL ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  const openApiConfig = new DocumentBuilder()
    .setTitle('HunchLabs API')
    .setDescription('India-first customer validation and research platform API (/v1)')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, openApiConfig);
  SwaggerModule.setup('v1/docs', app, document);

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
}

void bootstrap();
