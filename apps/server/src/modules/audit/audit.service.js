/**
 * Phase 12 Expansion — Append-Only Immutable Audit Service.
 *
 * Guarantees:
 * - Zero update or delete helpers exist for AuditEvent.
 * - Strips PII keys (email, clerkUserId, names, tokens) from metadata before persisting.
 */

import { AuditEvent } from '../../models/AuditEvent.js';

const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'clerkuserid',
  'preferredname',
  'fullname',
  'password',
  'token',
  'authorization',
  'cookie',
  'secret',
  'phone',
  'address',
]);

export function sanitizeAuditMetadata(rawMetadata) {
  if (!rawMetadata || typeof rawMetadata !== 'object' || Array.isArray(rawMetadata)) {
    return {};
  }
  const clean = {};
  for (const [key, value] of Object.entries(rawMetadata)) {
    if (FORBIDDEN_PII_KEYS.has(String(key).toLowerCase())) {
      continue;
    }
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      clean[key] = typeof value === 'string' ? value.slice(0, 240) : value;
    } else if (Array.isArray(value)) {
      clean[key] = value
        .slice(0, 12)
        .filter((v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
        .map((v) => (typeof v === 'string' ? v.slice(0, 120) : v));
    }
  }
  return clean;
}

export async function recordAuditEvent(
  {
    actorUserId = null,
    actorRoles = [],
    action,
    targetType,
    targetId,
    outcome = 'success',
    metadata = {},
  },
  { models: overrides = {} } = {},
) {
  const AuditModel = overrides.AuditEvent || AuditEvent;
  if (!AuditModel || typeof AuditModel.create !== 'function') {
    return null;
  }

  return AuditModel.create({
    actorUserId: actorUserId || null,
    actorRoles: Array.isArray(actorRoles) ? actorRoles.map(String).slice(0, 8) : [],
    action,
    targetType,
    targetId: String(targetId || 'unknown').slice(0, 120),
    outcome,
    metadata: sanitizeAuditMetadata(metadata),
  });
}

export function toPublicAuditEvent(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    actorUserId: doc.actorUserId ? String(doc.actorUserId) : null,
    actorRoles: Array.isArray(doc.actorRoles) ? doc.actorRoles : [],
    action: doc.action,
    targetType: doc.targetType,
    targetId: doc.targetId,
    outcome: doc.outcome || 'success',
    metadata: doc.metadata && typeof doc.metadata === 'object' ? doc.metadata : {},
    createdAt: doc.createdAt || null,
  };
}

function runQuery(query) {
  if (!query) return Promise.resolve([]);
  return typeof query.lean === 'function' ? query.lean() : Promise.resolve(query);
}

export async function listAuditEvents(
  { action, targetType, limit = 50 } = {},
  { models: overrides = {} } = {},
) {
  const AuditModel = overrides.AuditEvent || AuditEvent;
  const filter = {};
  if (action) filter.action = action;
  if (targetType) filter.targetType = targetType;

  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const rawQuery = AuditModel.find(filter);
  const ordered = rawQuery.sort?.({ createdAt: -1 })?.limit?.(safeLimit) || rawQuery;
  const docs = await runQuery(ordered);

  return {
    items: (Array.isArray(docs) ? docs : []).map(toPublicAuditEvent),
  };
}
