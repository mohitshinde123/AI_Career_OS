# TalentBridge — Release Notes

**Documentation snapshot:** 11 November 2026

## Phase 1 — Foundation

### Completed
- Clerk authentication.
- User onboarding.
- User profile management and persistence.
- Dashboard foundation.
- MongoDB Atlas integration.
- Health endpoints.
- Protected APIs.
- Validation and security middleware.

## Phase 2 — Marketplace & Career Discovery

### Completed
- Industry and role catalogues.
- Industry-role mapping.
- Marketplace APIs and UI.
- Role detail API.
- Published role-path retrieval.
- Career role exploration.
- Role descriptions and roadmap previews.
- Career goal selection APIs.
- Marketplace publication filters verified.

### In Progress
- CareerGoal lifecycle and persistence completion.

## Phase 3 — Curriculum, Roadmaps & Publication

### Completed
- Full Stack Developer (Global) curriculum imported and published.
- 23 skills imported and published.
- 23 role-skill requirements imported.
- Role Path Version 1 created and published.
- Global Roadmap Graph Version 1 created and published.
- 27 roadmap nodes approved.
- 53 roadmap edges approved.
- Graph validation passed.
- Publication workflow completed.
- Publication transaction committed.
- Publication audit passed 34/34.
- Marketplace publication requirements satisfied.
- Full Stack Developer visible in Marketplace.
- Post-publication validation completed.

## Roadmap experience — Completed
- Career-journey redesign and stages.
- Dashboard roadmap widgets.
- Next-step recommendations.
- Career Momentum widget.
- Progress ring.
- Skill/project/milestone counters.

## Dashboard — Resolved
- Analytics mapping fixed.
- Undefined values fixed.
- Dashboard displaying correct data.
- Roadmap statistics visible.

## 11 November 2026 — Stage progression gating

- Added a shared seven-stage mapping for Full Stack Developer (Global) v1.
- Enforced previous-stage completion on the server before new activities can start.
- Preserved existing in-progress, completed and verified learner progress.
- Kept node-level prerequisite rules and published curriculum unchanged.
- Added six stage-gating unit tests and runtime mapping validation.
- Added dedicated `TB_TEST_MONGODB_URI` support to lifecycle integration testing and documented local setup.

Live graph comparison, full-suite execution, lifecycle acceptance and production readiness remain pending.

## Current work in progress
- CareerGoal lifecycle completion.
- Activity start.
- Evidence submission.
- Activity completion.
- Progress persistence.
- Milestone unlocking.
- Dashboard auto-refresh from roadmap progress.
- Lifecycle testing.

## Pending
- Dedicated lifecycle test database configuration.

## Verification snapshot
- `npm run check` passed.
- 26 server tests passed, 0 failed.
- 1 roadmap lifecycle integration test passed, 0 failed.
- Lifecycle test confirmed database `test` and cleaned temporary fixtures.

These notes describe implementation state, not production release certification.
