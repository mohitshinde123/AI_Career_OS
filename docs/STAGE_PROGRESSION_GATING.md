# TalentBridge — Stage Progression Gating

**Implementation snapshot:** 11 November 2026  
**Scope:** Full Stack Developer (Global), Role Path v1 / Global Graph v1

## Approved rules implemented

1. Stage 1 is open by default; its activities still obey existing node-level prerequisites.
2. Stage N opens only when every activity assigned to Stage N−1 is in the exact `completed` state.
3. Existing node-level prerequisite logic is unchanged.
4. Existing `in_progress`, `completed` and `verified` states are preserved when stage gating is recalculated. In-progress work in a later stage remains accessible.
5. No curriculum, learning outcome, role-path, graph, node or edge content is changed.
6. No database schema or migration is introduced. Stage eligibility is derived at runtime and checked again before a node can start.
7. The server is authoritative. Client state is display-only.

## Approved stage-to-node mapping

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

## State behavior

- The stage gate only changes a node from `unlocked` to `locked` when its previous stage is incomplete.
- It does not change an existing `in_progress`, `completed` or `verified` state.
- Node-level `blockedBy` remains derived from the existing required-prerequisite edges.
- Stage lock information is returned separately as `stageUnlocked`, `stageNumber` and `stageBlockedBy`; it is not written into the progress schema.
- Stage completion is based on every stage activity having state `completed`. `verified` is preserved but does not substitute for `completed` in this rule.

## Verification

Automated unit tests cover:
- exact mapping coverage and duplicate/missing/unassigned node detection;
- Stage 1 default access;
- next-stage unlock only after all previous-stage activities are `completed`;
- `verified` not substituting for `completed`;
- preservation of existing in-progress and completed work.

The six stage-gating unit tests pass. Server syntax checks pass. Full server test suite and frontend production build remain blocked in the current build environment because dependency installation did not complete; rerun after a successful `npm ci`.

## Production acceptance still required

- Compare the live published graph v1 node IDs with the shared mapping using the read-only audit script.
- Run the full server test suite and lifecycle integration test against a dedicated isolated test database.
- Verify authenticated UI behavior against real Clerk and MongoDB configuration.
- Complete the remaining candidate lifecycle and production operations/security review.
