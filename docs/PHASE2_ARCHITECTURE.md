# Phase 2 Architecture — Marketplace & Career Discovery

**Status:** Marketplace and career discovery implemented  
**Last updated:** 1 November 2026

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

Career goal selection APIs are implemented; CareerGoal transactional persistence is implemented; lifecycle integration verification remains pending. Role visibility does not prove candidate roadmap creation, activity progress, evidence history or milestone state.

## 5. Security and data integrity

Preserve Phase 1 authentication and server-side ownership controls. Publication filtering must be enforced by the API. Exact schemas, collections, indexes and transaction boundaries must be derived from current source code.

## 6. Status

| Area | Status |
|---|---|
| Industry and role catalogues | **Completed** |
| Marketplace APIs and UI | **Completed** |
| Role details and roadmap previews | **Completed** |
| Published role-path retrieval | **Completed** |
| Publication filters | **Verified** |
| Career goal selection APIs | **Completed** |
| CareerGoal lifecycle | **In Progress** |
