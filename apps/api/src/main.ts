import 'dotenv/config';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { getAllowedOrigins } from './common/utils/app-url';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Fail fast on missing/weak configuration.
  const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];
  for (const key of required) {
    if (!process.env[key]) {
      Logger.error(`Missing required environment variable: ${key}`);
      process.exit(1);
    }
  }
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const prodRequired = process.env.VERCEL
      ? ['TOKEN_ENCRYPTION_KEY']
      : ['TOKEN_ENCRYPTION_KEY', 'PUBLIC_APP_URL', 'WEB_ORIGIN'];
    for (const key of prodRequired) {
      if (!process.env[key]) {
        Logger.error(`Missing required production environment variable: ${key}`);
        process.exit(1);
      }
    }
    if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
      Logger.error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');
      process.exit(1);
    }
    const mailTransport = (process.env.MAIL_TRANSPORT ?? 'nodemailer').toLowerCase();
    if (
      (mailTransport === 'nodemailer' || mailTransport === 'smtp') &&
      (!process.env.SMTP_HOST || !process.env.MAIL_FROM)
    ) {
      Logger.error('SMTP_HOST and MAIL_FROM are required when using Nodemailer SMTP in production');
      process.exit(1);
    }
  }

  app.set('trust proxy', 1);
  app.setGlobalPrefix('api/v1');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());

  const allowedOrigins = getAllowedOrigins();
  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new LoggingInterceptor());

  app.enableShutdownHooks();

  if (!isProd || process.env.ENABLE_SWAGGER === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('MediPass API')
      .setDescription('Clinic access authorization platform API')
      .setVersion('1.0.0')
      .addBearerAuth()
      .addCookieAuth('medipass_at')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port, '0.0.0.0');
  Logger.log(`MediPass API listening on :${port}`, 'Bootstrap');
}

bootstrap();
