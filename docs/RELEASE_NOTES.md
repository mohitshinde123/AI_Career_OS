# Release Notes — Phase 4 (Resume Studio)

- **Date:** 2026-11-28
- **Release state:** Phase 4 scope formally closed.

## Highlights & Technical Changes

- **Resume Rename & CORS Support:** `PATCH` is included in the server CORS allowed methods for `PATCH /resumes/:resumeId`.
- **Resume Route Regression Coverage:** The route test expects all 26 `/resumes` routes and verifies `requireAuth` before the upload middleware on the import route.
- **Draft Autosave, Manual Versioning & Direct Draft PDF:** `850 ms` draft autosave is separate from immutable version snapshots; explicit version saves/restores create numbered snapshots. Direct draft PDF export uses `GET /resumes/:resumeId/export.pdf` without forcing version creation.
- **Layout Density & Date Formats:** `compact`, `standard`, and `comfortable` density support spans contract/model/editor/preview/PDF rendering. Date validation supports `YYYY` and `YYYY-MM` formats.
- **Phase 4 Verification:** Owner-reported server check passed; server tests passed `57/57`; root `npm run build` passed; Phase 4 browser/database UAT passed for the recorded lifecycle, import, ownership, template/density and one-page/direct-draft PDF cases.

## Known Notes / Warnings

- Client production bundle triggers a non-blocking Vite warning for chunks larger than `500 kB`. The build exits successfully; optimization remains separately tracked.
- PDF claims are scoped to the template/density and page-length cases actually tested. This note does not assert all 18 template/density combinations or long-resume multi-page output passed.
- Phase 5 AI resume modules are outside this release's acceptance scope and are not authorized for further implementation by this release note.
