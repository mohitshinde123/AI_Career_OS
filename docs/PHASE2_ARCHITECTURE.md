# Phase 2 Architecture — Marketplace & Career Discovery

**Status:** Marketplace and career discovery implemented; candidate lifecycle subsequently validated under Phase 3  
**Original architecture snapshot:** 1 November 2026  
**Status reconciled:** 28 November 2026

## 1. Scope

Phase 2 builds on Phase 1 and adds industry catalogue, role catalogue, industry-role mapping, Marketplace APIs/UI, role detail retrieval, published role-path retrieval, career role exploration, role descriptions, roadmap previews and career goal selection APIs.

## 2. Capability flow

1. Authenticated user opens Marketplace.
2. Client requests industry and role catalogue data.
3. API applies implemented publication/discovery filters.
4. User explores a role and its details.
5. Client retrieves published role-path information and roadmap preview.
6. User can initiate career goal selection through implemented APIs.

This is a capability-level view, not a definition of undocumented internal call sequences or route names.

## 3. Marketplace and published content

Catalogue, mapping and Marketplace capabilities are implemented. Full Stack Developer is published and visible. The published role-path is Role Path Version 1 with Global Roadmap Graph Version 1.

## 4. CareerGoal boundary

The original 1 November architecture note left lifecycle integration verification pending. The later Phase 3 acceptance workflow records CareerGoal flow, roadmap flow, activity lifecycle, progress/roadmap synchronization and Dashboard synchronization as validated. This subsequent acceptance supersedes the earlier generic pending status.

Role visibility by itself still does not prove a candidate's persisted lifecycle; the separate Phase 3 workflow evidence is the basis for the later validation. See `PHASE3_ACCEPTANCE_CHECKLIST.md` and `PHASE3_FINAL_CLOSURE_RECORD.md`.

## 5. Security and data integrity

Preserve Phase 1 authentication and server-side ownership controls. Publication filtering must be enforced by the API. Exact schemas, collections, indexes and transaction boundaries must be derived from current source code.

## 6. Reconciled Status

| Area | Status |
|---|---|
| Industry and role catalogues | **Completed** |
| Marketplace APIs and UI | **Completed** |
| Role details and roadmap previews | **Completed** |
| Published role-path retrieval | **Completed** |
| Publication filters | **Verified** |
| Career goal selection APIs | **Completed** |
| CareerGoal/candidate lifecycle flow | **Validated in subsequent Phase 3 workflow** |

This reconciliation does not create a separate Phase 2 formal closure record or certify production readiness.
