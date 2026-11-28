import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { clerkMiddleware } from '@clerk/express';
import { env } from './config/env.js';
import { requestContext } from './middleware/request-context.js';
import {
  errorHandler,
  notFoundHandler,
} from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();
  let missingIpWarningLogged = false;

  // Clerk middleware must run before other Express middleware.
  app.use(
    clerkMiddleware({
      authorizedParties: [env.CLIENT_ORIGIN],
    }),
  );

  app.use(requestContext);

  app.disable('x-powered-by');

  app.use(
    helmet({
      crossOriginResourcePolicy: {
        policy: 'cross-origin',
      },
    }),
  );

  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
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
      exposedHeaders: ['X-Request-ID'],
    }),
  );

  app.use(
    express.json({
      limit: '32kb',
      strict: true,
    }),
  );

  const apiRateLimiter = rateLimit({
    windowMs: 60_000,
    limit: 100,
    standardHeaders: 'draft-8',
    legacyHeaders: false,

    keyGenerator: (req) => {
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
    },

    handler: (req, res) =>
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Try again shortly.',
          requestId: req.requestId,
        },
      }),
  });

  app.use('/api/v1', apiRateLimiter);
  app.use('/api/v1', apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}