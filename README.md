# TalentBridge

**AI-Powered Career Operating System**  
**Tagline:** One Platform. One Profile. Complete Career Success.

TalentBridge is designed to connect career discovery, role-specific learning paths, project evidence, resume intelligence, assessments, interviews, job opportunities, mentorship, and employer workflows through a shared career profile and a consistent career-state model.

> **Project status as of 30 November 2026:** Phases 1–5 have implementation progress recorded; Phases 3, 4, and 5 have explicit closure/sign-off evidence in the project handoff. Phase 1 and Phase 2 implementation was reported complete, but their formal closure evidence should be confirmed before treating them as formally signed off. Phases 6–12 remain future work. The final project build is intentionally locked until all 12 phases and project-wide acceptance are complete.

---

## Contents

- [Product vision](#product-vision)
- [Core platform architecture](#core-platform-architecture)
- [Technology overview](#technology-overview)
- [12-phase product roadmap and status](#12-phase-product-roadmap-and-status)
- [Completed phase details](#completed-phase-details)
- [Current engineering status](#current-engineering-status)
- [Development and change-control rules](#development-and-change-control-rules)
- [Final project completion and release gate](#final-project-completion-and-release-gate)
- [Documentation and repository notes](#documentation-and-repository-notes)

---

## Product vision

TalentBridge aims to be more than a job portal or a collection of independent career tools. It is intended to be a **Career Operating System** that helps a person move through a connected journey:

1. Create a profile and select a career direction.
2. Understand the requirements of a target role.
3. Follow a role-specific roadmap and demonstrate skills.
4. Build projects and maintain portfolio evidence.
5. Create and improve a resume using real career information.
6. Assess readiness and practice interviews.
7. Receive relevant next actions and discover jobs.
8. Connect with mentors, communities, and employers.

The platform should preserve continuity across these activities. Users should not need to repeatedly recreate the same profile, project, skill, or career-goal information in disconnected modules.

## Core platform architecture

The product is organized around shared capabilities rather than isolated feature pages.

### Shared Career State

The common representation of a user's career context. It should connect the user's profile, selected career goals, skills, projects, evidence, resume information, readiness, and career progress. Individual product modules should consume and update the authoritative owner of each piece of information instead of creating competing copies.

### Role Tree Engine

The role-specific roadmap and requirement graph. It represents role requirements, skills, prerequisites, stages, and progress. Published role paths and verified evidence must remain distinct from unverified user claims.

### Next Best Action Engine

The future orchestration capability that turns career gaps and platform context into prioritized actions. Earlier phases may provide structured outcomes to it, but should not create a second action or career-state system.

### Resume Studio and AI Copilot

Resume Studio owns editable resume content, layouts, saved versions, and export workflows. The AI Copilot supports import, analysis, optimization, and cover-letter generation while keeping the user in control of changes.

### Multi-role roadmaps

The roadmap architecture is intended to support multiple career paths, including:

- Full-Stack Developer
- Backend Developer
- SDE-1

Role-specific requirements and evidence must be driven by the applicable published role path rather than a single generic skill checklist.

## Technology overview

The project uses a MERN-oriented application architecture:

- **MongoDB** for application data.
- **Express and Node.js** for server APIs and business services.
- **React** for the client application.
- **Clerk** for authentication context used by authenticated server routes.
- **Zod** for environment/request validation where implemented.
- **Groq** as the primary configured AI provider and **Gemini** as the secondary/fallback provider in the Resume AI workflow.
- **Multer** for multipart resume uploads, with in-memory handling in the existing import flow.
- Existing document tooling for PDF/DOCX extraction and PDF export, including the packages already present in the project.

This is a high-level inventory, not a pinned dependency manifest. The current `package.json` files and lockfile are authoritative for exact package versions and scripts.

---

## 12-phase product roadmap and status

The following is the **owner-approved product phase order**. It must not be confused with the original PRD releases, technical-specification phases, or internal milestone labels such as P5-A through P5-E.

| Phase | Product area | Scope summary | Current status |
|---|---|---|---|
| **1** | Foundation | Landing, authentication, onboarding, profile, dashboard | Core implementation reported complete; formal acceptance closure should be confirmed because earlier acceptance notes retained manual/visual/operational items. |
| **2** | Industry Library, Role Marketplace & Career Selection | Industry/role discovery, role catalogue, career selection and CareerGoal lifecycle | Implementation reported complete and CareerGoal lifecycle reported validated; formal closure record should be confirmed. |
| **3** | Role Roadmap Tree Engine | Published role paths, roadmap graph, prerequisites, stages, requirements, evidence and progress | **Formally closed / founder approved — 13 November 2026.** |
| **4** | Resume Builder / Resume Studio | Resume editing, layouts/templates, draft lifecycle, versions, import/export and PDF | **Formally closed — 28 November 2026.** |
| **5** | Resume Analyzer / AI Resume Intelligence | Resume import, JD analysis, evidence-grounded optimization, cover letters, PDF export, security and privacy | **P5-A through P5-E complete; P5-E signed off.** |
| **6** | Projects & Portfolio | Structured project records and portfolio capabilities integrated with shared career context | Not started / next planned phase. |
| **7** | Assessments & Readiness | Role-aligned assessments and readiness evaluation | Planned. |
| **8** | AI Interview Studio | AI-supported interview practice and evaluation | Planned. |
| **9** | Career State & Next Best Action | Career-state orchestration and prioritized next actions | Planned. |
| **10** | Jobs & Applications | Job discovery and application workflows | Planned. |
| **11** | Mentorship & Community | Mentor discovery, engagement and community capabilities | Planned. |
| **12** | Employer & Admin | Employer-facing workflows and administrative capabilities | Planned. |

**Status interpretation:** “Reported complete” means completion was described in the project handoff. “Formally closed” or “signed off” is reserved for phases with an explicit owner/founder closure decision recorded in the available project context. This README does not claim that Phases 6–12 have been implemented.

---

## Completed phase details

### Phase 1 — Foundation

**Scope:**

- Public landing experience.
- Authentication.
- User onboarding.
- Profile foundation.
- Main dashboard.

**Status:** Core implementation was reported complete. An earlier acceptance checklist still identified manual, visual, and operational items. Confirm the latest acceptance checklist and owner sign-off before recording Phase 1 as formally closed.

### Phase 2 — Industry Library, Role Marketplace & Career Selection

**Scope:**

- Industry and role catalogue experience.
- Role marketplace and career discovery.
- Career selection and CareerGoal lifecycle.

**Status:** Implementation and CareerGoal lifecycle validation were reported complete. A separate formal closure record was not established in the available handoff, so confirm the current owner sign-off before marking it formally closed.

### Phase 3 — Role Roadmap Tree Engine

**Formal closure:** 13 November 2026.  
**Approved path:** Full Stack Developer (Global), JavaScript/MERN path v1.

Recorded closure details:

- 23 skills.
- 23 role-skill requirements.
- Roadmap graph v1 with 27 nodes and 53 edges.
- Published role-path and graph work was accepted by the owner/founder.

**Accepted limitations recorded at closure:**

- A separate 27-node integration test was skipped.
- A Vite bundle-size warning above 500 kB remained.

These limitations must not be retrospectively described as passed or optimized. They should be considered in later integration and project-wide release verification where relevant.

### Phase 4 — Resume Builder / Resume Studio

**Formal closure:** 28 November 2026.

Recorded verification included:

- 57/57 server tests passed at the Phase 4 closure checkpoint.
- Successful build at that checkpoint.
- Manual browser/database UAT covering lifecycle behavior, rename, autosave/refresh, duplicate/archive, save/restore, two-account isolation, profile/roadmap import, tested templates/density, and PDF behavior.

**Accepted limitations recorded at closure:**

- Not all 18 template/density combinations were tested.
- Long multi-page resume cases were not all tested.
- A build-size warning above 500 kB remained.

The historical Phase 4 build result does not unlock the final project-wide production build. The global build gate remains locked until all phases are complete.

### Phase 5 — Resume Analyzer / AI Resume Intelligence

**Status:** P5-A, P5-B, P5-C, P5-D, and P5-E are reported complete; P5-E security, privacy, and release controls are signed off.

Phase 5 extends Resume Studio. It does not replace the resume editor or create a competing resume source of truth.

#### Functional scope

- PDF/DOCX resume import.
- Merge and Replace import behavior.
- Text extraction and normalization.
- 5 MiB upload limit and supported PDF/DOCX validation.
- 60,000-character extracted-text processing limit with a visible truncation warning.
- Job-description analysis.
- Role-aware requirement and evidence matching.
- Evidence-grounded resume content suggestions.
- User-controlled edit, accept, and dismiss behavior.
- Cover-letter generation from the current editable resume draft.
- Cover-letter editing, copy, and PDF export.

#### Source-of-truth and concurrency rules

- `Resume.draftContent` is the source for current-draft analysis and cover-letter generation.
- `ResumeVersion` remains the immutable saved-version history.
- AI suggestions do not modify the resume until accepted by the user and applied through the existing Resume Studio lifecycle.
- Ownership checks use the established owner identity fields, including `ownerUserId` and `clerkUserId` where applicable.
- Optimistic concurrency is used to protect against stale writes.
- A conflict returns HTTP 409 with `RESUME_VERSION_CONFLICT` where the approved contract applies.
- Cover-letter generation checks freshness before and after provider generation so a changed draft cannot silently produce a current-looking stale result.

#### AI provider behavior

- Groq is the primary provider when configured.
- Gemini is the secondary/fallback provider under the implemented fallback rules.
- Provider keys remain server-side.
- AI-generated statements must be grounded in supplied resume facts or approved evidence.
- A missing resume fact is not proof that the user lacks a real-world skill.
- AI suggestions remain proposals requiring user review.

#### P5-E security and privacy verification reported

The P5-E handoff reports an audit of:

- Tenant/ownership isolation across resume, roadmap and evidence services.
- Resume upload validation, including single-file enforcement, file-size limits, extension/MIME checks and PDF/ZIP signature verification.
- Prompt-injection boundaries and claim/numeric grounding checks in relevant AI services.
- Provider fallback and error handling.
- Helmet security headers.
- CORS configuration.
- `/api/v1` API rate limiting.
- Zod environment validation.
- Cover-letter PDF output validation and filename checks.
- Unsupported multipart upload rejection with HTTP 415 and `UNSUPPORTED_RESUME_FILE`.
- Missing Clerk authentication context forwarding through `requireAuth`.

#### Phase 5 verification evidence reported

| Checkpoint | Reported result |
|---|---|
| P5-B.5 MongoDB ownership/concurrency suite | 9/9 passed against isolated `talentbridge_phase5_test` database; no production database was used. |
| P5-B.5 full server suite checkpoint | 101/101 passed, 0 failed, 0 skipped. |
| P5-E `npm run check:server` | Passed after correcting the server package `check` script. |
| P5-E server test suite | 38/38 passed, 0 failures. |
| P5-E regression tests | Cover-letter PDF output, numeric-claim grounding, unsupported upload rejection, and missing Clerk auth-context forwarding. |

The 101-test result is the reported P5-B.5 checkpoint; the 38-test result is the later P5-E test-suite result after the P5-E changes. They refer to different checkpoints and should not be added together or treated as one test count.

---

## Current engineering status

### Next planned phase: Phase 6 — Projects & Portfolio

The next recommended activity is **P6-A: read-only baseline and requirements audit**. Do not begin by creating new collections or UI modules.

P6-A should inspect the current repository and approved PRD/Technical Specification to establish:

1. Existing project/portfolio models, routes, services and client components.
2. Existing Shared Career State project relationships.
3. Existing role requirements and evidence integration points.
4. Existing Resume Studio project-section integration.
5. Existing artifact or upload behavior, if required by approved specifications.
6. Requirement-to-code mapping and verified implementation gaps.
7. Duplicate/conflicting functionality and dependencies.
8. Open product decisions that require owner approval.
9. Phase 6 milestones, acceptance criteria and test plan.

**P6-A is read-only:** no code changes, schema changes, dependency additions, or changes to Phases 1–5 until the audit report is reviewed and scope is approved.

### Remaining phases

After Phase 6, follow the approved order without skipping or merging phases:

- Phase 7 — Assessments & Readiness.
- Phase 8 — AI Interview Studio.
- Phase 9 — Career State & Next Best Action.
- Phase 10 — Jobs & Applications.
- Phase 11 — Mentorship & Community.
- Phase 12 — Employer & Admin.

Each phase should have a baseline audit, approved scope, implementation milestones, automated tests, integration tests, end-to-end acceptance evidence, and explicit owner closure before the next phase is treated as complete.

---

## Development and change-control rules

These rules preserve the approved product architecture and the work already completed.

1. **Use the owner-approved 12-phase roadmap order.** Do not confuse it with PRD releases, technical-specification phases, or internal milestone labels.
2. **Use the PRD and Technical Specification as requirements authority.** If a requirement is unclear, mark it as requiring an owner decision rather than inventing behavior.
3. **Audit before implementing.** Inspect existing code, data models, APIs and tests before creating anything new.
4. **Do not duplicate existing modules.** Extend canonical services and components when a verified gap requires it.
5. **Do not redesign or expand scope without approval.** Avoid unrequested features and architectural changes.
6. **Preserve completed phases.** New work must not regress authentication, career goals, role roadmaps, Resume Studio, or Resume AI behavior.
7. **Keep data ownership explicit.** Each domain has one authoritative source. Other modules should integrate through defined contracts.
8. **Keep user claims separate from verified evidence.** A resume statement or project description does not automatically complete a roadmap requirement.
9. **Require user control over AI-generated changes.** AI output is a proposal, not an authoritative update to career state or resume content.
10. **Protect tenant boundaries.** Enforce authenticated ownership on the server for every private read, write, analysis, upload and export operation.
11. **Use evidence-based phase closure.** Record the exact test command, result, environment, manual checks, limitations and owner approval.
12. **Do not treat a reported result as an independently rerun result.** Handoff documentation must identify who ran a check and when.

### Final build lock

> **`npm run build` is intentionally deferred/locked until the very end of the full project.**

Do not run it as a phase-level gate during Phases 6–12. Continue using the approved development checks, targeted tests, integration tests, lint/type checks, and other non-production-build validation commands defined by the repository.

Unlock the final production build only after:

- Phases 1–12 are implemented and formally accepted.
- Cross-phase integration is verified.
- The complete regression suite passes.
- Security, privacy, data integrity and deployment configuration are reviewed.
- Known limitations are documented and owner-accepted.

Then run the final build, resolve release-blocking failures, and complete staging and production smoke tests.

---

## Final project completion and release gate

The project is complete only when all 12 phases have explicit acceptance evidence and the integrated platform works as one coherent system.

The final release gate should include:

- Authentication, tenant isolation and authorization across all modules.
- Shared Career State consistency and data ownership.
- Published role-path integrity, requirement/evidence semantics and progress correctness.
- Project and portfolio workflows.
- Resume Studio and Resume AI integrity, including concurrency and saved-version behavior.
- Assessment and interview workflows.
- Next Best Action orchestration and career-state consistency.
- Jobs and application workflows.
- Mentorship/community workflows.
- Employer/admin authorization and operational controls.
- End-to-end regression across representative user journeys.
- Production environment configuration, secrets management, backups, observability and rollback readiness.
- Final production build and deployment smoke checks.

No phase should be marked complete solely because its UI renders or its unit tests pass. Acceptance should include the required API, persistence, security, integration and user-workflow evidence.

---

## Documentation and repository notes

Keep this README aligned with the current repository and owner-approved phase decisions. When a phase changes status:

1. Update the status table above.
2. Add its scope, implementation summary, test evidence and accepted limitations under **Completed phase details**.
3. Record the formal sign-off date and approver where available.
4. Update the next planned phase and its readiness gate.
5. Preserve the final build lock until the full project completion gate is met.

The local working repository previously reported for this project is:

```text
C:\Users\mohit\Desktop\Projects Folder\Setup\TalentBridge_Phase1
```

Confirm the current local path before running commands. This README is a project-status handoff document; it does not replace the approved PRD, Technical Specification, architecture decisions, phase acceptance reports, or executable test results.

---

**TalentBridge — One Platform. One Profile. Complete Career Success.**
