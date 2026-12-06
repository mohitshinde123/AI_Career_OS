import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { clerkMiddleware } from '@clerk/express';
import { env } from './config/env.js';
import {
  inspectClerkKeyConfig,
  resolveAuthorizedParties,
} from './config/clerk-env.js';
import { requestContext } from './middleware/request-context.js';
import {
  errorHandler,
  notFoundHandler,
} from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { createDistributedRateLimitStore } from './lib/distributed-store.js';
import { createClerkWebhookHandler } from './modules/account/clerk-webhook.service.js';

const clientDistDir = fileURLToPath(new URL('../../client/dist', import.meta.url));
const clientIndexHtml = path.join(clientDistDir, 'index.html');

export function createApp(options = {}) {
  const app = express();
  app.set('trust proxy', 1);
  let missingIpWarningLogged = false;

  app.use(requestContext);

  app.disable('x-powered-by');

  const appUrl = env.APP_URL || process.env.APP_URL || '';
  const sharedAppUrl = env.SHARED_APP_URL || process.env.SHARED_APP_URL || '';
  const isIframePreviewRuntime =
    process.env.ALLOW_IFRAME_PREVIEW === 'true'
    || /\.run\.app(?:\/|$)/i.test(appUrl)
    || /\.run\.app(?:\/|$)/i.test(sharedAppUrl);
  const enforceStrictProdHeaders = env.NODE_ENV === 'production' && !isIframePreviewRuntime;

  app.use(
    helmet({
      contentSecurityPolicy: enforceStrictProdHeaders
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'", 'https://*.clerk.accounts.dev', 'https://*.clerk.com'],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
              connectSrc: ["'self'", 'https://*.clerk.accounts.dev', 'https://*.clerk.com', 'https://api.github.com'],
              frameSrc: ["'self'", 'https://*.clerk.accounts.dev', 'https://*.clerk.com'],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'none'"],
            },
          }
        : false,
      frameguard: enforceStrictProdHeaders ? { action: 'deny' } : false,
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
    }),
  );

  const authorizedParties = resolveAuthorizedParties({
    clientOrigin: env.CLIENT_ORIGIN,
    port: env.PORT,
    appUrl,
    sharedAppUrl,
    renderExternalUrl: process.env.RENDER_EXTERNAL_URL,
    vercelUrl: process.env.VERCEL_URL,
    extraAuthorizedParties: env.CLERK_AUTHORIZED_PARTIES || process.env.CLERK_AUTHORIZED_PARTIES,
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || authorizedParties.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: [
        'GET',
        'POST',
        'PUT',
        'DELETE', 'PATCH', 'OPTIONS',
      ],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
      ],
      exposedHeaders: ['X-Request-ID', 'Retry-After'],
    }),
  );

  const resolveRateLimitKey = (req) => {
    // Prefer Express's resolved client IP.
    // Fall back to the underlying socket address when necessary.
    // Do not trust X-Forwarded-For directly.
    const clientIp =
      req.ip ||
      req.socket?.remoteAddress ||
      req.connection?.remoteAddress;

    if (
      typeof clientIp === 'string' &&
      clientIp.trim()
    ) {
      return ipKeyGenerator(clientIp.trim(), 56);
    }

    // Fail closed: requests without a resolvable IP share
    // one bounded fallback rate-limit bucket.
    if (!missingIpWarningLogged) {
      console.error(
        '[RateLimit] Request IP and socket remoteAddress are unavailable; using the shared fallback bucket.',
      );

      missingIpWarningLogged = true;
    }

    return 'unknown-client-ip';
  };

  const clerkWebhookRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: createDistributedRateLimitStore({ prefix: 'webhook-clerk', windowMs: 60_000 }),
    keyGenerator: resolveRateLimitKey,
    handler: (req, res) =>
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many webhook requests. Try again shortly.',
          requestId: req.requestId,
        },
      }),
  });

  // Mount Svix-verified Clerk webhook strictly BEFORE express.json() and BEFORE clerkMiddleware
  // so signature verification receives exact raw request bytes and is not blocked by user JWT auth.
  app.post(
    '/api/v1/webhooks/clerk',
    clerkWebhookRateLimiter,
    express.raw({ type: 'application/json', limit: '256kb' }),
    createClerkWebhookHandler(options.clerkWebhookOptions),
  );

  app.use(
    express.json({
      limit: '512kb',
      strict: true,
    }),
  );

  const apiRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: createDistributedRateLimitStore({ prefix: 'api-global', windowMs: 60_000 }),
    keyGenerator: resolveRateLimitKey,
    handler: (req, res) =>
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Try again shortly.',
          requestId: req.requestId,
        },
      }),
  });

  // Scope Clerk middleware to /api/v1 only so static frontend assets and SPA routes are served directly.
  const clerkConfig = inspectClerkKeyConfig({
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    secretKey: env.CLERK_SECRET_KEY,
    nodeEnv: env.NODE_ENV,
  });
  for (const warning of clerkConfig.warnings) {
    console.warn(warning);
  }

  if (clerkConfig.configured) {
    // Keep process.env aligned with normalized keys so Clerk SDK singletons
    // (such as clerkClient) never read whitespace-corrupted key strings.
    if (process.env.CLERK_SECRET_KEY !== clerkConfig.secretKey) {
      process.env.CLERK_SECRET_KEY = clerkConfig.secretKey;
    }
    if (process.env.CLERK_PUBLISHABLE_KEY !== clerkConfig.publishableKey) {
      process.env.CLERK_PUBLISHABLE_KEY = clerkConfig.publishableKey;
    }

    const clerkAuthMiddleware = clerkMiddleware({
      publishableKey: clerkConfig.publishableKey,
      secretKey: clerkConfig.secretKey,
      authorizedParties,
    });
    app.use('/api/v1', clerkAuthMiddleware);
    app.use('/api/chat', clerkAuthMiddleware);
  }

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1', apiRouter);
  app.use('/api/chat', apiRateLimiter, chatRouter);
  app.use('/api', notFoundHandler);

  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method === 'GET' && fs.existsSync(clientIndexHtml)) {
        return res.sendFile(clientIndexHtml);
      }
      return next();
    });
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}