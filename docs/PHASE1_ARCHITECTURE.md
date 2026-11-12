# Phase 1 Architecture

**Status:** Foundation implemented  
**Last updated:** 1 November 2026

## 1. Scope

Phase 1 establishes the Landing Page, Clerk authentication, onboarding, profile management, Dashboard foundation, MongoDB Atlas persistence, health endpoints, protected APIs and validation/security middleware.

## 2. Technology baseline

| Layer | Technology |
|---|---|
| Frontend | React with Vite |
| Backend | Node.js with Express |
| Authentication | Clerk |
| Database | MongoDB Atlas |
| Data access | Mongoose |
| Language | JavaScript |

## 3. High-level request flow

1. User interacts with the React client.
2. Clerk manages authentication.
3. Client calls the Express API.
4. Protected middleware verifies the Clerk session.
5. Validated, ownership-scoped services execute.
6. Mongoose accesses MongoDB Atlas.
7. API returns the result.

## 4. Architecture principles

- Authentication is delegated to Clerk.
- Internal user records map to authenticated Clerk identities.
- User-owned operations are scoped server-side.
- Input is validated at the API boundary.
- Readiness reflects required dependency state.
- Secrets remain in environment configuration.
- Dashboard foundation must not fabricate user progress or career metrics.

## 5. Phase 1 capability status

| Capability | Status |
|---|---|
| Clerk authentication | **Completed** |
| Onboarding | **Completed** |
| Profile management | **Completed** |
| Dashboard foundation | **Completed** |
| MongoDB Atlas integration | **Completed** |
| Health endpoints | **Completed** |
| Protected APIs | **Completed** |
| Profile persistence | **Completed** |
| Validation/security middleware | **Completed** |

## 6. Later-phase additions

Phase 2 adds industry/role discovery, Marketplace APIs/UI, role details and career-goal selection. Phase 3 adds published curriculum, skills, role-skill requirements, role-path versions and roadmap graph content. Later roadmap experience work adds career-journey presentation and roadmap-oriented Dashboard widgets.

Do not treat these additions as changes to the Phase 1 architecture unless confirmed by source code and approved architecture decisions.

## 7. Data and contract caution

Do not infer collection names, field names, indexes, route schemas, transaction boundaries or lifecycle guarantees from this high-level document. Actual Mongoose models, validators, routes and index scripts are authoritative.

## 8. Verification boundary

Local checks recorded 1 November 2026: project check passed; 26 server tests passed; one roadmap lifecycle integration test passed against a database confirmed as `test`; temporary fixtures were cleaned up. Dedicated lifecycle test URI remains pending. Production readiness is not established.
