# TalentBridge - Stage Progression Gating

**Implementation snapshot:** 13 November 2026  
**Scope:** Full Stack Developer (Global), Role Path v1 / Global Graph v1  
**Status:** Implemented and accepted with documented integration-test exception

## 1. Approved rules implemented

1. Stage 1 is open by default; its activities still obey existing node-level prerequisites.
2. Stage N opens only when every activity assigned to Stage N-1 is in the exact `completed` state.
3. Existing node-level prerequisite logic is unchanged.
4. Existing `in_progress`, `completed` and `verified` states are preserved when stage gating is recalculated. In-progress work in a later stage remains accessible.
5. No curriculum, learning outcome, role-path, graph, node or edge content is changed.
6. No database schema or migration is introduced. Stage eligibility is derived at runtime and checked again before a node can start.
7. The server is authoritative. Client state is display-only.

## 2. Approved stage-to-node mapping

The node IDs are stored once in `packages/contracts/src/roadmap-stages.js` and shared by the client and server.

| Stage | Stage ID | Activities |
|---|---|---:|
| 1 | `web-foundations` | 3 |
| 2 | `javascript-foundations` | 4 |
| 3 | `backend-development` | 5 |
| 4 | `frontend-development` | 2 |
| 5 | `fullstack-engineering` | 6 |
| 6 | `engineering-practice` | 5 |
| 7 | `employment-preparation` | 2 |
| **Total** | | **27** |

At runtime, the server verifies that the published graph has exactly one stage assignment for every node. Missing, duplicate or unassigned node IDs fail closed with `ROADMAP_STAGE_MAPPING_INVALID`; they are not silently omitted.

## 3. State behavior

- The stage gate only changes a node from `unlocked` to `locked` when its previous stage is incomplete.
- It does not change an existing `in_progress`, `completed` or `verified` state.
- Node-level `blockedBy` remains derived from existing required-prerequisite edges.
- Stage lock information is returned separately as `stageUnlocked`, `stageNumber` and `stageBlockedBy`; it is not written into the progress schema.
- Stage completion is based on every stage activity having state `completed`.
- `verified` is preserved but does not substitute for `completed` in the stage-unlock rule.

## 4. Automated unit tests

Command: `node --test apps/server/test/roadmap.stage-gating.test.js`

Result:

- 6 tests passed.
- 0 failed.

Coverage:

- Exact mapping coverage and duplicate/missing/unassigned node detection.
- Stage 1 default access.
- Next-stage unlock only after all previous-stage activities are `completed`.
- `verified` does not substitute for `completed`.
- Preservation of existing in-progress and completed work.

## 5. Full server test suite

Command: `npm test --workspace apps/server`

Result:

- 34 tests passed.
- 0 failed.
- 0 skipped.

## 6. Server syntax validation

Command: `npm run check:server`

Result:

- Passed.
- Exit code: 0.

## 7. Live published-node audit

The read-only audit utility was run using the configured MongoDB URI.

Command: `node .\verify-published-nodes.mjs`

Observed output:

- Connected database: `test`.
- Audit mode: `READ-ONLY`.
- Published node count: 27.
- Duplicate published IDs: `[]`.
- Stage mapping: PASS.
- Final result: `READ-ONLY NODE AUDIT PASSED`.

This verifies that the live published graph node IDs in the connected test database match the approved mapping without duplicate published IDs.

The audit was read-only. It did not perform database writes.

## 8. Production client build

Command: `npm run build`

Result:

- Vite production build succeeded.
- 265 modules transformed.
- Build completed in 946 ms.

Warning:

- A minified JavaScript chunk exceeded 500 kB.
- The warning did not cause the build to fail.
- No bundle optimization changes were included in this milestone.

## 9. Authenticated UI validation

The founder reported that all six behaviors passed:

1. Stage 1 is open by default.
2. Stage 2 remains locked until every Stage 1 activity is completed.
3. Completing all activities in a stage unlocks the next stage.
4. `verified` alone does not unlock the next stage.
5. Existing `in_progress` work in a later stage remains accessible.
6. Existing `completed`, `verified` and `in_progress` statuses remain preserved.

These are founder-reported authenticated UI validation results. They are not represented as independently observed test execution.

## 10. Accepted integration-test exception

A separate 27-node stage-gating integration test was considered.

The founder explicitly decided to skip this test because the focused unit tests, full server suite and authenticated UI checks were considered sufficient for accepting the milestone.

Decision:

- Integration test: **NOT RUN**.
- Integration-test result: **NOT APPLICABLE - INTENTIONALLY SKIPPED**.
- Acceptance: **FOUNDER-ACCEPTED TEST-SCOPE EXCEPTION**.

This must not be reported as a passing integration test.

The earlier generic roadmap lifecycle integration test is separate and does not substitute for this dedicated stage-gating integration test.

## 11. Final milestone decision

The seven-stage progression gating milestone is:

**IMPLEMENTED AND ACCEPTED WITH DOCUMENTED TEST-SCOPE EXCEPTION.**

Evidence includes:

- Approved shared mapping.
- Six focused stage-gating unit tests passed.
- Full server suite passed (34/34).
- Server syntax check passed.
- Read-only audit of all 27 published nodes passed.
- Production client build passed with a documented bundle-size warning.
- Six authenticated UI behaviors reported passing by the founder.

No curriculum, graph, node, edge, schema or migration changes were introduced as part of stage gating.

This milestone forms part of the now-closed Phase 3. Formal phase closure is recorded in `PHASE3_FINAL_CLOSURE_RECORD.md`.
