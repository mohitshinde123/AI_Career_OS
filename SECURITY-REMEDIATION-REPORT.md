# Rate-Limiting and Quota Remediation Report

**Date:** 2026-12-06  
**Repository:** TalentBridge  
**Scope:** Remediation of the six findings documented in `SECURITY-REVIEW.md`.

## Executive summary

Implemented fixes for all six rate-limiting and quota findings. Expensive AI and quota paths now use fail-closed distributed limits; the assessment service quota is atomic; rate-limit responses expose standard error envelopes and retry timing; and the client handles retry timing without automatic retries.

## Remediation details

| # | Finding | Fix delivered |
|---|---|---|
| 1 | Company prep-plan generation lacked a per-user AI quota. | Added a distributed **10 requests/hour/user** limiter before the prep-plan handler. It keys by authenticated user ID with IP fallback, fails closed if the store is unavailable, and returns a standard `429` envelope with `Retry-After`. |
| 2 | Resume file import was outside the resume-AI quota. | Applied the existing **20 requests/hour/user** `resume-ai-http` limiter after authentication and upload validation, before import parsing and model work. Invalid/oversized uploads therefore fail before consuming quota. |
| 3 | Assessment service quota had a count-then-create race. | Replaced the check with an atomic distributed `assessment-attempt-service` bucket reservation capped at **five attempts/hour/user**. Limit errors retain the `429` code and retry metadata. |
| 4 | Coach service quota used the wrong helper signature/result fields. | Corrected the positional call and hit-count check. The service uses a distinct bucket from `coach-ask-http`, preserving the route’s intended **20/hour** cap without double-incrementing one bucket. |
| 5 | Limiter store failure behavior was implicit. | Added explicit `fail-open` (default) and `fail-closed` modes. Fail-open retains memory fallback and emits structured warnings; fail-closed logs errors, avoids memory fallback, and returns a standard `503`. AI/quota limiters use fail-closed mode. |
| 6 | Chat error shape and client retry timing were inconsistent. | Chat limiter responses now use the standard API error envelope and include `Retry-After`. The client parses structured and legacy error bodies, supports integer-seconds and HTTP-date headers, adds a wait hint, and does not automatically retry `429` or `503`. CORS exposes `Retry-After`. |

## Files changed

**Server implementation and middleware**

- `apps/server/src/app.js`
- `apps/server/src/lib/distributed-store.js`
- `apps/server/src/middleware/error-handler.js`
- `apps/server/src/middleware/rate-limit-response.js` (new)
- `apps/server/src/routes/index.js`
- `apps/server/src/modules/companies/companies.routes.js`
- `apps/server/src/modules/assessments/assessment.service.js`
- `apps/server/src/modules/coach/coach.service.js`
- `apps/server/src/modules/chat/chat.routes.js`
- `apps/server/src/modules/interviews/interview.service.js`

**Tests**

- `apps/server/src/lib/distributed-store.test.js`
- `apps/server/src/modules/companies/companies.service.test.js`
- `apps/server/src/modules/assessments/assessment-integration.test.js`
- `apps/server/src/modules/coach/coach.service.test.js`
- `apps/server/src/modules/chat/chat.service.test.js`
- `apps/server/src/modules/interviews/interview.service.test.js`
- `apps/server/test/resumes/resume.routes.test.js`
- `apps/client/src/lib/api.test.js` (new)

**Client**

- `apps/client/src/lib/api.js`

## Verification

- `npm run check` — passed; server/contracts syntax validation and client production build succeeded. The build reported its existing large-chunk advisory.
- Focused regression tests — **53 passed, 0 failed**.
- `npm test` — **366 passed**. The command exited unsuccessfully because the project database integration suite requires explicit `TB_ALLOW_DEV_DB_PROJECT_TESTS` approval; its 33 child tests were cancelled. That database-write guard was not enabled.

## Deployment follow-up

Verify that production ingress sanitizes forwarded IP headers and prevents direct-origin access. The deployment proxy topology cannot be confirmed from repository code alone.
