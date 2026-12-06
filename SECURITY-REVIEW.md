# TalentBridge Security Audit: Rate Limiting, Quotas, and Abuse Protection

**Audit date:** 2026-12-06  
**Scope:** Read-only review of `apps/server`, `apps/client`, `packages/contracts`, and package manifests.  
**Status:** No source files were modified during the audit.

## Findings summary

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `apps/server/src/modules/companies/companies.routes.js` | 87-96 | Authenticated company prep-plan generation invokes AI without a per-user quota; only the shared IP limit applies. | 9/10 |
| 2 | 🟡 MEDIUM | `apps/server/src/routes/index.js` | 771-794 | Resume file import invokes AI but is not covered by the resume-AI limiter. Upload size/count caps do apply. | 9/10 |
| 3 | 🟡 MEDIUM | `apps/server/src/modules/assessments/assessment.service.js` | 695-708, 764-766 | The intended five-attempts/hour service quota uses a non-atomic count-then-create check, allowing concurrent requests to exceed it. | 8/10 |
| 4 | ⚪ LOW | `apps/server/src/modules/coach/coach.service.js` | 397-410 | The service-level Coach quota call does not match the limiter helper's signature/result shape. The route-level 20/hour limiter still protects the endpoint. | 9/10 |
| 5 | ⚪ LOW | `apps/server/src/lib/distributed-store.js` | 157-236 | Limiter storage falls back to process-local memory when MongoDB is unavailable, weakening enforcement across instances and after restarts. | 9/10 |
| 6 | ⚪ LOW | `apps/client/src/lib/api.js` | 11-30, 119-127, 220-226 | Client errors do not preserve `Retry-After`; chat's top-level string `error` also falls back to a generic client message. No automatic retry loop was found. | 9/10 |

No confirmed Critical or High-severity vulnerability was identified.

## Existing implementation inventory

| Control | Limit and key | Storage and references |
|---|---|---|
| Global API limiter | 100 requests per 60 seconds; Express `req.ip`, with socket-address fallback and IPv6 normalization. | Mongo-backed fixed-window buckets, with per-process memory fallback. Applies to `/api/v1` and `/api/chat`. `apps/server/src/app.js:107-128, 163-180, 209-211`; `apps/server/src/lib/distributed-store.js:142-150, 157-236` |
| Clerk webhook limiter | 120 requests per 60 seconds, keyed by IP. | Separate `webhook-clerk` bucket. `apps/server/src/app.js:130-153` |
| Resume AI / JD analysis | 20 requests per hour per user; shared across covered resume-AI endpoints and job-matcher JD analysis. | Distributed `resume-ai-http` bucket. `apps/server/src/routes/index.js:319-339, 777-794, 1184-1187` |
| Career Coach ask | 20 requests per hour per user at the route. | Distributed route limiter. The separate service quota is defective (finding 4). `apps/server/src/routes/index.js:359-379, 1064-1068` |
| Career Guide chat | 20 requests per 60 seconds per user. | Distributed `career-guide-chat` bucket. `apps/server/src/modules/chat/chat.routes.js:12-25`; `apps/server/src/routes/index.js:1071-1083` |
| Interview creation | 10 requests per hour per user at both route and service levels. | Separate distributed buckets. `apps/server/src/routes/index.js:297-317, 977-981`; `apps/server/src/modules/interviews/interview.service.js:334-352` |
| Assessment attempts | Route limit: 20 per hour per user. Intended service limit: 5 per hour per user on creation. | Distributed route limiter; service quota is non-atomic (finding 3). `apps/server/src/routes/index.js:275-295, 922-936`; `apps/server/src/modules/assessments/assessment.service.js:695-708, 764-766` |
| Public lookups and proof actions | Profiles and dossiers: 60/minute/IP; inquiries: 15/hour/IP; repo verification: 20/hour/user at route and 5/minute/user in service. | Distributed buckets. `apps/server/src/routes/index.js:341-357, 381-415, 417-436, 1016-1021, 1243-1255`; `apps/server/src/modules/evidence/github-evidence-verifier.service.js:31-44` |
| Mongo limiter storage | Fixed-window counters with a unique key and TTL expiry index. | `rate_limit_buckets` collection. `apps/server/src/models/RateLimitBucket.js:5-43` |
| Request and file caps | JSON: 512 KiB; webhook raw body: 256 KiB; resume upload: 5 MiB, one file, five fields, 8 KiB per field, six parts. | Upload uses in-memory storage. `apps/server/src/app.js:147-161`; `apps/server/src/modules/resumes/resume-upload.middleware.js:3-22` |

The audit identified `express-rate-limit` and a custom Mongo-backed limiter. No Redis/Upstash-backed limiter was identified in the reviewed implementation. `packages/contracts/src` did not contain rate-limit, quota, 429, or `Retry-After` contracts.

## Route coverage matrix

The global IP limiter applies to routes mounted under `/api/v1` and `/api/chat`. JSON parsing and Clerk middleware run before that limiter. Authenticated route groups use `requireAuth`; public groups do not.

| Route group | Auth | Additional limiter(s) | Risk |
|---|---|---|---|
| `/health/live`, `/health/ready` | Public | Global 100/IP/min | Medium — readiness performs DB/catalog work and shares an IP bucket. `apps/server/src/routes/index.js:439-468` |
| `/webhooks/clerk` | Svix signature | 120/IP/min; separate from global limiter | Medium — legitimate webhook volume from a shared source IP could be throttled. `apps/server/src/app.js:130-153` |
| Profile, onboarding, industries, roles, career goals, roadmaps | Authenticated | Global only | Safe |
| Resume CRUD, versions, exports | Authenticated | Global only | Safe |
| Resume AI and JD matching | Authenticated | 20/user/hour on covered endpoints | Safe |
| Resume file import | Authenticated | Global only; upload caps apply | Medium — model-backed import lacks the resume-AI quota. `apps/server/src/routes/index.js:771-775`; `apps/server/src/modules/resumes/resume-import.service.js:2743-2745` |
| Skill gaps, next-best-action | Authenticated | Global only | Medium — no endpoint-specific limiter found |
| Evidence | Authenticated | Global; repo verification has 5/user/minute service quota | Safe |
| Assessments | Authenticated | 20/user/hour route limit; intended 5/hour service cap | Medium — service cap has a concurrency race |
| Account export/deletion | Authenticated | Global only | Safe |
| Interviews | Authenticated | Session creation 10/user/hour at route and service; no dedicated limiter for turns/completion | Medium |
| Public profiles | Public | 60/IP/minute plus global | Medium — IP sharing can affect unrelated users |
| Career Coach | Authenticated | 20/user/hour route limit | Safe — service quota bug is compensated by route protection |
| Chat (`/api/chat`, `/api/v1/chat`) | Authenticated | 20/user/minute plus global | Safe |
| Outcomes, campus, employer, admin | Authenticated; role checks on privileged groups | Global only | Medium — no group-specific limiter found |
| Public proof dossiers and inquiries | Public | Dossiers 60/IP/minute; inquiries 15/IP/hour | Medium — IP sharing can affect unrelated users |
| Proof repository verification | Authenticated | 20/user/hour route plus 5/user/minute service | Safe |
| Verified jobs and applications | Authenticated; employer checks where applicable | Global only | Safe |
| Company routes, including prep-plan generation | Authenticated at router | Global only for prep-plan | Medium — prep-plan generation lacks a per-user AI quota. `apps/server/src/routes/index.js:1315`; `apps/server/src/modules/companies/companies.routes.js:87-96` |

## Vulnerabilities and edge cases

### AI-backed endpoints without a per-user quota

- **Company prep-plan generation:** Authenticated `POST /companies/:slug/prep-plan` has no route-specific limiter. It invokes model generation; the only request limit is the global IP limiter. `apps/server/src/routes/index.js:1315`; `apps/server/src/modules/companies/companies.routes.js:87-96`; `apps/server/src/modules/companies/companies.prep-plan.service.js:538-541, 583-592, 638-651`.
- **Resume file import:** Authenticated `POST /resumes/:resumeId/import-file` has upload caps but does not use the resume-AI limiter. Its service invokes model generation. `apps/server/src/routes/index.js:771-775`; `apps/server/src/modules/resumes/resume-import.service.js:2677-2680, 2743-2745`.

### Quota enforcement and storage

- **Assessment quota race:** The five/hour service quota checks `countDocuments` before creating an attempt; concurrent requests can pass the check together. `apps/server/src/modules/assessments/assessment.service.js:695-708, 764-766`.
- **Limiter store fallback:** When MongoDB limiter operations fail or are unavailable, enforcement falls back to a per-process memory map. Limits are then not shared across instances and reset when a process restarts. `apps/server/src/lib/distributed-store.js:157-236`.
- **Coach service quota mismatch:** The Coach service calls `incrementRateLimitBucket` with an object despite its positional signature, then checks a result property that the helper does not return. The route-level 20/user/hour limiter remains active. `apps/server/src/lib/distributed-store.js:8-10, 142-150`; `apps/server/src/modules/coach/coach.service.js:397-410`; route limiter: `apps/server/src/routes/index.js:359-379`.

### Proxy, middleware, and shared-IP considerations

- The app trusts one proxy hop and keys global limits by `req.ip`. Production must ensure that the configured proxy sanitizes forwarded IP headers and that the origin cannot be reached directly; the repository does not establish that topology. `apps/server/src/app.js:29, 107-128`.
- JSON parsing (up to 512 KiB) and Clerk middleware run before the global limiter. The webhook is separately rate-limited before raw-body parsing and has a 256 KiB body cap. `apps/server/src/app.js:130-180, 200-211`.
- The global 100/IP/minute bucket and public lookup limits can be shared by unrelated users behind NAT or campus Wi-Fi. This is an availability/lockout edge case.

### Webhooks, health checks, uploads, and client handling

- Health endpoints are unauthenticated and share the global API IP limiter; `/health/ready` performs database/catalog work. `apps/server/src/routes/index.js:439-468`.
- The Clerk webhook bypasses the global limiter but has its own 120/IP/minute limiter, 256 KiB raw-body cap, and signature verification. `apps/server/src/app.js:130-153`; `apps/server/src/modules/account/clerk-webhook.service.js:8-22`.
- JSON, webhook raw-body, and resume upload size limits are present. Resume file import nevertheless lacks its AI-specific quota.
- The client does not retain `Retry-After`; no automatic retry loop was found. The chat limiter returns a top-level string `error`, while the generic client looks for `error.message` and may show a generic message. `apps/client/src/lib/api.js:11-30, 119-127, 220-226`; `apps/server/src/modules/chat/chat.routes.js:12-25`.

## Prioritized fix plan

### P0 before launch

None identified by this audit.

### P1 soon after launch

1. Add an atomic, shared per-user AI quota to company prep-plan generation and resume file import, before expensive model work.
2. Replace the assessment count-then-create check with an atomic distributed quota reservation.
3. Define an explicit limiter-store failure policy; process-local fallback does not provide equivalent multi-instance enforcement for expensive actions.
4. Verify the production proxy chain matches the one-hop trust setting, sanitizes forwarded IP headers, and prevents direct-origin access.

### Follow-up

- Correct the Coach service quota call while retaining the route-level limiter.
- Preserve and surface `Retry-After` in client errors; keep automatic retries disabled for non-idempotent operations unless deliberately designed.
