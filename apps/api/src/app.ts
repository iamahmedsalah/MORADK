import 'reflect-metadata';
import { randomUUID } from 'node:crypto';

import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Module } from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { AccountActions } from './account-actions.js';
import { AccountMail } from './account-mail.js';
import { BuyerRegistration } from './buyer-registration.js';
import { Catalog } from './catalog.js';
import { Commerce } from './commerce.js';
import { Db } from './db.js';
import { GoogleIdentity } from './google-identity.js';
import { HttpApi } from './http.js';
import { AccessGuard, Identity } from './identity.js';
import { Media } from './media.js';
import { apiPrefix, openapi } from './openapi.js';
import { Organizations } from './organizations.js';
import { Outbox } from './outbox.js';
import { Recommendations } from './recommendations.js';
import { log } from './runtime.js';
import { VoiceTranscription } from './voice-transcription.js';

export const swaggerPath = 'docs';

export function swaggerEnabled() {
  return process.env.APP_ENV === 'local';
}

@Catch()
class HttpErrorFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      const payload = error.getResponse();
      if (typeof payload === 'object' && 'code' in payload) {
        return response.status(error.getStatus()).json(payload);
      }
      const status = error.getStatus();
      const codes: Record<number, string> = {
        400: 'INVALID_REQUEST',
        404: 'ROUTE_NOT_FOUND',
        413: 'REQUEST_TOO_LARGE',
        415: 'UNSUPPORTED_CONTENT_TYPE',
      };
      return response.status(status).json({ code: codes[status] ?? 'REQUEST_FAILED' });
    }
    const databaseCode =
      error instanceof Error && 'code' in error && typeof error.code === 'string' && /^[0-9A-Z]{5}$/.test(error.code)
        ? error.code
        : undefined;
    const requestId = response.getHeader('X-Request-Id');
    log('api', 'error', 'api.unexpected_error', {
      requestId: typeof requestId === 'string' ? requestId : undefined,
      databaseCode,
    });
    return response.status(500).json({ code: 'INTERNAL_ERROR' });
  }
}

@Module({
  controllers: [HttpApi],
  providers: [
    Db,
    AccountActions,
    BuyerRegistration,
    AccountMail,
    Identity,
    GoogleIdentity,
    Organizations,
    Catalog,
    Commerce,
    Outbox,
    Recommendations,
    VoiceTranscription,
    Media,
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
})
class MarketplaceModule {}

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(MarketplaceModule, {
    logger: false,
    abortOnError: false,
  });
  const db = app.get(Db);
  db.pool.on('error', () => log('api', 'error', 'database.connection_lost', {}));
  app.setGlobalPrefix(apiPrefix.slice(1));
  app.disable('x-powered-by');
  if (process.env.TRUST_LOCAL_PROXY === '1') app.set('trust proxy', 1);
  app.use((request: Request, response: Response, next: () => void) => {
    const requestId = randomUUID();
    const started = performance.now();
    response.setHeader('X-Request-Id', requestId);
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (process.env.APP_ENV) {
      response.on('finish', () => {
        const route: unknown = request.route?.path;
        log('api', 'info', 'api.request', {
          requestId,
          method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(request.method)
            ? request.method
            : 'OTHER',
          route: typeof route === 'string' ? route : undefined,
          status: response.statusCode,
          durationMs: Math.round(performance.now() - started),
        });
      });
    }
    next();
  });
  app.useBodyParser('json', { limit: '32kb' });
  app.useGlobalFilters(new HttpErrorFilter());
  if (swaggerEnabled()) {
    SwaggerModule.setup(swaggerPath, app, openapi, {
      useGlobalPrefix: true,
      raw: false,
      swaggerUrl: `${apiPrefix}/openapi.json`,
      customSiteTitle: 'MORADK API',
      swaggerOptions: { persistAuthorization: false, validatorUrl: null },
    });
  }
  return app;
}
