# Phase 1 API Reference

**Status:** Foundation API implemented  
**Last updated:** 1 November 2026

## 1. Purpose and boundary

This document records the Phase 1 API surface at the level supported by the project record. The actual Express route definitions, request validators and response schemas remain authoritative. Phase 2/3 capabilities do not retroactively change this contract.

## 2. Authentication

- Clerk is the authentication provider.
- Protected APIs require a verified Clerk session.
- The server maps the authenticated Clerk identity to the internal TalentBridge user.
- Never expose Clerk secrets in client code, documentation or logs.
- Treat a route as public only when its actual route/middleware definition confirms that.

## 3. Phase 1 endpoint inventory

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Readiness, including MongoDB connection state |
| GET | `/api/v1/me` | Current authenticated user/profile context |
| GET | `/api/v1/profile` | Retrieve profile |
| PUT | `/api/v1/profile` | Update profile |
| PUT | `/api/v1/onboarding` | Persist onboarding information |

Confirm exact mount prefixes and schemas against current server routes before changing integrations. Do not add fields/endpoints based only on this summary.

## 4. Health checks

`GET /health/live` reports process liveness. `GET /health/ready` reports readiness based on required dependencies, including MongoDB connectivity; it must not report ready when MongoDB is disconnected.

## 5. Profile and onboarding behavior

The API supports authenticated user/profile context, onboarding persistence, profile retrieval/update, server-side validation and ownership-scoped access. Exact allowed fields, enums, validation constraints and error shapes must be read from the implementation.

## 6. Security expectations

- Verify Clerk sessions server-side for protected routes.
- Scope profile operations to the authenticated internal user.
- Reject invalid or unsupported input.
- Never trust client-supplied owner identifiers.
- Use safe errors; do not expose secrets or stack traces.
- Preserve configured CORS restrictions, request IDs, security headers, request-size limits and rate limiting.

## 7. Later-phase boundary

Marketplace, role detail, published role-path retrieval, industry-role mapping, CareerGoal and roadmap lifecycle APIs belong to later phases. Their exact paths, methods and schemas must be read from current route definitions and phase-specific API documentation. This file intentionally does not invent those contracts.

## 8. Verification

Recorded 1 November 2026: `npm run check` passed; server tests 26 passed/0 failed; roadmap lifecycle integration test 1 passed/0 failed. These results are not a complete endpoint-by-endpoint API contract report.
