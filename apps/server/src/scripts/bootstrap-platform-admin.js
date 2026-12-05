/**
 * TalentBridge Platform Admin Bootstrap CLI (Pure Modern JS)
 *
 * Usage:
 *   npm run bootstrap:admin --workspace apps/server -- --clerk-user-id=user_2abc...
 *   node src/scripts/bootstrap-platform-admin.js --clerk-user-id=user_2abc...
 *   TALENTBRIDGE_ADMIN_CLERK_USER_ID=user_2abc... npm run bootstrap:admin --workspace apps/server
 *
 * Idempotently grants `platform_admin` to an existing TalentBridge User record
 * and records a PII-free append-only AuditEvent.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { User } from '../models/User.js';
import { recordAuditEvent } from '../modules/audit/audit.service.js';

const CLERK_USER_ID_PATTERN = /^user_[A-Za-z0-9]{8,80}$/;

export function parseClerkUserIdArg(argv = process.argv.slice(2), envObj = process.env) {
  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i] || '').trim();
    if (token.startsWith('--clerk-user-id=')) {
      return token.slice('--clerk-user-id='.length).trim();
    }
    if (token === '--clerk-user-id' && argv[i + 1]) {
      return String(argv[i + 1]).trim();
    }
    if (!token.startsWith('--') && token.length > 0) {
      return token;
    }
  }
  return String(envObj?.TALENTBRIDGE_ADMIN_CLERK_USER_ID || '').trim();
}

export function validateClerkUserId(clerkUserId) {
  const trimmed = String(clerkUserId || '').trim();
  if (!trimmed) {
    throw new Error(
      'Missing Clerk user ID. Pass --clerk-user-id=user_... or set TALENTBRIDGE_ADMIN_CLERK_USER_ID.',
    );
  }
  if (!CLERK_USER_ID_PATTERN.test(trimmed)) {
    throw new Error(
      `Invalid Clerk user ID format "${trimmed}". Expected a real Clerk ID like "user_2x...".`,
    );
  }
  return trimmed;
}

/**
 * Idempotently grants `platform_admin` to the user matching `clerkUserId`
 * and appends a PII-free AuditEvent.
 */
export async function grantPlatformAdminRole(
  rawClerkUserId,
  { models: overrides = {} } = {},
) {
  const clerkUserId = validateClerkUserId(rawClerkUserId);
  const UserModel = overrides.User || User;
  const AuditModel = overrides.AuditEvent || AuditEvent;

  const user = await UserModel.findOne({ clerkUserId });
  if (!user) {
    const err = new Error(
      `No TalentBridge user found for clerkUserId "${clerkUserId}". Sign in once in the app first, then re-run bootstrap:admin.`,
    );
    err.code = 'USER_NOT_FOUND';
    throw err;
  }

  const currentRoles = Array.isArray(user.roles) && user.roles.length > 0
    ? [...user.roles]
    : ['candidate'];
  const alreadyAdmin = currentRoles.includes('platform_admin');

  if (alreadyAdmin) {
    return {
      userId: String(user._id),
      roles: currentRoles,
      changed: false,
      auditRecorded: false,
    };
  }

  const nextRoles = [...new Set([...currentRoles, 'platform_admin'])];
  user.roles = nextRoles;
  await user.save();

  await recordAuditEvent(
    {
      actorUserId: user._id,
      actorRoles: ['platform_admin'],
      action: 'user_roles_updated',
      targetType: 'user',
      targetId: String(user._id),
      outcome: 'success',
      metadata: {
        source: 'cli_bootstrap',
        addedRole: 'platform_admin',
        roleCount: nextRoles.length,
      },
    },
    { models: { AuditEvent: AuditModel } },
  );

  return {
    userId: String(user._id),
    roles: nextRoles,
    changed: true,
    auditRecorded: true,
  };
}

const isDirectExecution = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  try {
    const clerkUserId = parseClerkUserIdArg();
    validateClerkUserId(clerkUserId);
    const connected = await connectDatabase();
    if (!connected) {
      throw new Error('MONGODB_URI is not configured in this shell environment.');
    }
    const result = await grantPlatformAdminRole(clerkUserId);
    if (result.changed) {
      console.log(
        `[bootstrap:admin] Granted platform_admin to user ${result.userId}. Active roles: ${result.roles.join(', ')}`,
      );
    } else {
      console.log(
        `[bootstrap:admin] User ${result.userId} already has platform_admin. Active roles: ${result.roles.join(', ')}`,
      );
    }
  } catch (error) {
    console.error(`[bootstrap:admin] Error: ${error?.message || error}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase().catch(() => undefined);
  }
}
