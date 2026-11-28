# Phase 2 API Reference — Marketplace & Career Discovery

**Status:** Phase 2 APIs implemented; candidate CareerGoal flow subsequently validated under Phase 3  
**Original API snapshot:** 1 November 2026  
**Status reconciled:** 28 November 2026

## 1. Purpose

Phase 2 provides industry/role discovery and Marketplace capabilities. This document records the capability inventory; actual Express routes, validators and response schemas are authoritative.

## 2. API capability inventory

| Capability | Status |
|---|---|
| Industry catalogue APIs | **Implemented** |
| Role catalogue APIs | **Implemented** |
| Marketplace APIs | **Implemented** |
| Role detail API | **Implemented** |
| Published role-path retrieval | **Implemented** |
| Industry-role mapping | **Implemented** |
| Career goal selection APIs | **Implemented** |
| CareerGoal/candidate lifecycle flow | **Subsequently validated in Phase 3 workflow** |

## 3. Discovery and Marketplace

The implemented API layer supports industry and role catalogues and their mapping. Marketplace APIs expose roles subject to implemented publication filters. A role detail API and published role-path retrieval are implemented. Full Stack Developer (Global) is published and visible.

Exact filters, pagination, sorting, route paths and response structures must be read from current implementation. Do not infer unsupported query parameters or response properties from the UI.

## 4. Career goal selection and lifecycle

Career goal selection APIs were implemented in Phase 2. The 1 November snapshot left candidate CareerGoal persistence/lifecycle verification pending. That pending status was later superseded by the Phase 3 workflow acceptance, which records CareerGoal flow, roadmap flow, activity lifecycle, progress/roadmap synchronization and Dashboard synchronization as validated. See `PHASE3_ACCEPTANCE_CHECKLIST.md` and `PHASE3_FINAL_CLOSURE_RECORD.md`.

This cross-reference records the later accepted workflow evidence; it does not claim that every possible transaction failure mode, production scenario or unlisted API edge case was independently tested during this 28 November documentation update.

## 5. Security

Preserve Phase 1 authentication, validation and server-side ownership controls. User-specific career goal operations must be authorized and ownership-scoped by the server.

## 6. Verification boundary

- Marketplace publication filters satisfied; Full Stack Developer visible.
- CareerGoal and candidate roadmap lifecycle flow subsequently validated in the Phase 3 acceptance workflow.
- No separate Phase 2 formal closure record is asserted in this documentation set.

## 7. Contract maintenance

Before changing this document, inspect route registration, validators, controllers/services, Mongoose models and tests. Document only behavior supported by those sources.
