import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { purgeUserAccountData } from './account.service.js';

export const DEFAULT_SVIX_TOLERANCE_SECONDS = 300;

function readHeader(headers, name) {
  if (!headers || typeof headers !== 'object') return '';
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return Array.isArray(value) ? String(value[0] || '').trim() : String(value || '').trim();
    }
  }
  return '';
}

function decodeSvixSecret(secret) {
  const trimmed = String(secret || '').trim();
  if (!trimmed) {
    return null;
  }
  const base64Part = trimmed.startsWith('whsec_') ? trimmed.slice('whsec_'.length) : trimmed;
  if (!base64Part) {
    return null;
  }
  return Buffer.from(base64Part, 'base64');
}

function timingSafeBase64Equal(expectedBase64, candidateBase64) {
  try {
    const a = Buffer.from(expectedBase64, 'base64');
    const b = Buffer.from(candidateBase64, 'base64');
    if (a.length === 0 || a.length !== b.length) {
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/**
 * Verifies a Clerk/Svix webhook HMAC-SHA256 signature using built-in `node:crypto`.
 * Enforces ±300s timestamp replay protection and constant-time comparison across
 * space-separated `v1,<base64>` signature tokens.
 */
export function verifyClerkWebhookSignature({
  rawBody,
  headers,
  secret,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = DEFAULT_SVIX_TOLERANCE_SECONDS,
}) {
  const keyBytes = decodeSvixSecret(secret);
  if (!keyBytes || keyBytes.length === 0) {
    return { ok: false, statusCode: 503, code: 'WEBHOOK_NOT_CONFIGURED', message: 'Webhook signing secret is not configured.' };
  }

  const svixId = readHeader(headers, 'svix-id');
  const svixTimestamp = readHeader(headers, 'svix-timestamp');
  const svixSignature = readHeader(headers, 'svix-signature');

  if (!svixId || !svixTimestamp || !svixSignature) {
    return {
      ok: false,
      statusCode: 400,
      code: 'WEBHOOK_MISSING_HEADERS',
      message: 'Missing required Svix signature headers.',
    };
  }

  if (!/^\d+$/.test(svixTimestamp)) {
    return {
      ok: false,
      statusCode: 400,
      code: 'WEBHOOK_INVALID_TIMESTAMP',
      message: 'Webhook timestamp header is invalid.',
    };
  }

  const timestampSeconds = Number.parseInt(svixTimestamp, 10);
  if (!Number.isSafeInteger(timestampSeconds) || Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) {
    return {
      ok: false,
      statusCode: 401,
      code: 'WEBHOOK_TIMESTAMP_OUT_OF_RANGE',
      message: 'Webhook timestamp is outside the allowed replay window.',
    };
  }

  const bodyString = Buffer.isBuffer(rawBody)
    ? rawBody.toString('utf8')
    : (typeof rawBody === 'string' ? rawBody : '');

  const signedContent = `${svixId}.${svixTimestamp}.${bodyString}`;
  const expectedSignature = crypto
    .createHmac('sha256', keyBytes)
    .update(signedContent, 'utf8')
    .digest('base64');

  const signatureTokens = svixSignature.split(/\s+/).filter(Boolean);
  let matched = false;

  for (const token of signatureTokens) {
    const commaIdx = token.indexOf(',');
    if (commaIdx <= 0) continue;
    const version = token.slice(0, commaIdx);
    const candidate = token.slice(commaIdx + 1);
    if (version !== 'v1' || !candidate) continue;
    if (timingSafeBase64Equal(expectedSignature, candidate)) {
      matched = true;
      break;
    }
  }

  if (!matched) {
    return {
      ok: false,
      statusCode: 401,
      code: 'WEBHOOK_INVALID_SIGNATURE',
      message: 'Webhook signature verification failed.',
    };
  }

  return {
    ok: true,
    svixId,
    timestampSeconds,
  };
}

export function createClerkWebhookHandler({
  getSecret = () => env.CLERK_WEBHOOK_SECRET || process.env.CLERK_WEBHOOK_SECRET || '',
  purgeFn = purgeUserAccountData,
  nowSecondsFn = () => Math.floor(Date.now() / 1000),
} = {}) {
  return async function clerkWebhookHandler(req, res, next) {
    try {
      if (!Buffer.isBuffer(req.body)) {
        return res.status(400).json({
          error: {
            code: 'WEBHOOK_RAW_BODY_REQUIRED',
            message: 'Webhook endpoint requires raw JSON payload bytes.',
            requestId: req.requestId,
          },
        });
      }

      const secret = String(getSecret() || '').trim();
      const verification = verifyClerkWebhookSignature({
        rawBody: req.body,
        headers: req.headers,
        secret,
        nowSeconds: nowSecondsFn(),
      });

      if (!verification.ok) {
        return res.status(verification.statusCode).json({
          error: {
            code: verification.code,
            message: verification.message,
            requestId: req.requestId,
          },
        });
      }

      let event;
      try {
        event = JSON.parse(req.body.toString('utf8'));
      } catch {
        return res.status(400).json({
          error: {
            code: 'WEBHOOK_INVALID_JSON',
            message: 'Webhook payload is not valid JSON.',
            requestId: req.requestId,
          },
        });
      }

      const eventType = typeof event?.type === 'string' ? event.type : '';
      if (eventType === 'user.deleted') {
        const clerkUserId = typeof event?.data?.id === 'string' ? event.data.id.trim() : '';
        if (!clerkUserId) {
          return res.status(400).json({
            error: {
              code: 'WEBHOOK_MISSING_USER_ID',
              message: 'user.deleted webhook payload is missing data.id.',
              requestId: req.requestId,
            },
          });
        }

        const purgeResult = await purgeFn({ clerkUserId });
        return res.status(200).json({
          data: {
            received: true,
            eventType,
            handled: true,
            purge: {
              totalDeleted: purgeResult.totalDeleted,
              alreadyDeleted: purgeResult.alreadyDeleted,
              collectionCount: purgeResult.collectionCount,
            },
          },
        });
      }

      return res.status(200).json({
        data: {
          received: true,
          eventType,
          handled: false,
        },
      });
    } catch (error) {
      return next(error);
    }
  };
}
