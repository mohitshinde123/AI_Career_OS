# Phase 2 API Reference — Marketplace & Career Discovery

**Status:** Phase 2 APIs implemented  
**Last updated:** 1 November 2026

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
| CareerGoal persistence/lifecycle | **In Progress** |

## 3. Discovery and Marketplace

The implemented API layer supports industry and role catalogues and their mapping. Marketplace APIs expose roles subject to implemented publication filters. A role detail API and published role-path retrieval are implemented. Full Stack Developer (Global) is published and visible.

Exact filters, pagination, sorting, route paths and response structures must be read from current implementation. Do not infer unsupported query parameters or response properties from the UI.

## 4. Career goal selection

Career goal selection APIs are implemented. CareerGoal persistence/lifecycle completion remains in progress. Selection API availability does not prove all lifecycle operations or persistence scenarios have passed acceptance.

## 5. Security

Preserve Phase 1 authentication, validation and server-side ownership controls. User-specific career goal operations must be authorized and ownership-scoped by the server.

## 6. Verification boundary

Verified: Marketplace publication filters satisfied; Full Stack Developer visible; career goal selection APIs reported implemented.

In progress: CareerGoal lifecycle completion and end-to-end persistence verification.

## 7. Contract maintenance

Before changing this document, inspect route registration, validators, controllers/services, Mongoose models and tests. Document only behavior supported by those sources.
