# TalentBridge — Current Blockers

**Last updated:** 11 November 2026

## 1. Active blockers and open verification

| Item | Status | Required outcome |
|---|---|---|
| CareerGoal transactional integration test | **Pending execution** | Run create/select/history/ownership test against dedicated test DB |
| Activity start flow | **In Progress** | Verify valid start transition and persisted state |
| Evidence submission flow | **In Progress** | Verify submission, validation and persisted evidence |
| Activity completion flow | **In Progress** | Verify completion transition and applicable rules |
| Progress persistence | **In Progress** | Verify progress survives reload/re-entry |
| Milestone unlocking | **In Progress** | Verify milestone eligibility and unlock behavior |
| Dashboard auto-refresh | **In Progress** | Verify Dashboard reflects persisted lifecycle changes |
| Lifecycle testing | **In Progress** | Complete lifecycle acceptance coverage |
| Dedicated lifecycle test database | **Pending** | Configure and verify `TB_TEST_MONGODB_URI` |
| Stage gate live graph verification | **Pending** | Compare all 27 persisted node IDs against the shared seven-stage mapping |
| Full automated suite / frontend build | **Blocked in current build environment** | Complete dependency installation, then rerun checks |

## 2. Test database

A local lifecycle integration test passed after confirming the connected database name was `test`; the test reported temporary fixtures cleaned up. However, a dedicated `TB_TEST_MONGODB_URI` is not configured. Dedicated test-database configuration and isolation remain open.

Before enabling test writes:
1. Confirm target database is isolated and disposable.
2. Configure the dedicated test URI locally.
3. Verify actual connected database name at runtime.
4. Keep explicit test-write permission safeguards.
5. Confirm fixture cleanup after successful and failed runs.

Never paste MongoDB connection strings, passwords or credentials into documentation or chat.

## 3. Lifecycle acceptance boundary

The passing integration test does not close every lifecycle requirement. CareerGoal persistence, activity start, evidence submission, activity completion, progress persistence, milestone unlocking and Dashboard auto-refresh each require explicit evidence.

## 4. Implemented, verification pending

- Server-authoritative seven-stage progression gate for Full Stack Developer Global v1.
- Runtime validation that all published graph nodes have exactly one stage assignment.
- Preservation of existing in-progress, completed and verified progress states.
- Six focused stage-gating unit tests passed; server syntax checks passed.

## 5. Resolved items

- Full Stack Developer content publication.
- Graph validation and publication transaction.
- Marketplace publication filters and role visibility.
- Publication audit (34/34).
- Dashboard analytics mapping issue.
- Undefined Dashboard values.
- Roadmap career-journey redesign.

## 6. Production readiness

Production deployment, production credentials, network policy, backup/restore, monitoring, TLS and privacy/security review are not certified by current local checks.
