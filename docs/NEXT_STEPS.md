# TalentBridge — Next Steps

**Last updated:** 11 November 2026  
**Priority:** Complete candidate lifecycle verification without disturbing approved published content.

## 1. Priority 1 — Verify stage progression gate

1. Run the read-only published-node audit against the dedicated test database.
2. Confirm all 27 published node IDs match the shared stage mapping exactly once.
3. Run `node --test apps/server/test/roadmap.stage-gating.test.js` and the full server suite after dependencies are installed.
4. Verify the stage lock/unlock behavior in the authenticated UI.

**Exit condition:** Published graph mapping and stage progression behavior pass with no curriculum or progress changes.

## 2. Priority 2 — Isolate lifecycle testing

1. Configure a dedicated `TB_TEST_MONGODB_URI`.
2. Confirm it points to an isolated test database.
3. Verify actual connected database name at runtime.
4. Keep explicit test-write safeguards.
5. Confirm fixtures are cleaned after successful and failed runs.

**Exit condition:** Lifecycle tests consistently use the dedicated isolated test database.

## 3. Priority 3 — Complete CareerGoal lifecycle

1. Run the new CareerGoal integration test against the dedicated test DB.
2. Verify create/select behavior against approved role and published role-path version.
3. Verify retrieval after refresh/re-entry and superseded history.
4. Verify ownership isolation.
5. Record test evidence.

**Exit condition:** CareerGoal persistence and retrieval pass agreed acceptance scenarios.

## 4. Priority 4 — Verify roadmap activity lifecycle

Verify the implemented sequence and actual service rules:
1. Activity start.
2. Evidence submission.
3. Activity completion.
4. Progress persistence.
5. Milestone unlocking.

For each operation, verify authorization/ownership, validation, expected state transition, database persistence, reload/re-entry behavior and rejection of invalid transitions. Do not invent state names or rules; derive them from current implementation and approved graph policy.

## 5. Priority 5 — Verify Dashboard synchronization

1. Start an eligible activity.
2. Submit required evidence where applicable.
3. Complete the activity under implemented rules.
4. Reload/revisit Dashboard.
5. Verify activity, skill, project, milestone and progress indicators reflect persisted data.
6. Verify Career Momentum and next-step recommendations update from actual state.

**Exit condition:** Dashboard reflects persisted lifecycle progress, not stale or fabricated values.

## 6. Priority 6 — Regression and release gate

Run from project root:

```powershell
npm run check
npm test --workspace apps/server
npm run test:lifecycle:dev --workspace apps/server
```

Use the dedicated test URI and approved safeguards before lifecycle tests. Record command/environment, connected database name (never URI), pass/fail totals, fixture cleanup and skipped/blocked tests.

## 7. Preserve published content

Do not modify approved Full Stack Developer Global v1 curriculum, role path or graph while completing lifecycle work unless a separately reviewed defect requires a controlled content revision.

## 8. Final lifecycle acceptance

Close lifecycle work only when CareerGoal persistence, activity start, evidence submission, activity completion, progress persistence, milestone unlocking and Dashboard auto-refresh each have passing evidence.

Production deployment readiness remains a separate review covering production configuration, security, privacy, operations, backup/restore, monitoring and TLS.
