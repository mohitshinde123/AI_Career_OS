# TalentBridge — MERN Career Platform

TalentBridge is a JavaScript-based career platform built with React, Node.js, Express, MongoDB Atlas and Clerk authentication. The repository includes the Phase 1 foundation, Phase 2 career discovery and Marketplace, the application for the published Full Stack Developer (Global) v1 curriculum/roadmap, and the candidate roadmap lifecycle. Published catalogue and curriculum records remain in MongoDB Atlas; the ZIP does not contain database records or a reconstructed curriculum seed.

## Current implementation status

- Authentication, onboarding, profile, Marketplace and published role-path discovery are implemented.
- Full Stack Developer (Global) role path v1 and roadmap graph v1 are published (23 skills, 23 role requirements, 27 roadmap nodes and 53 edges).
- Roadmap activity start, evidence submission, completion, persistence and analytics services are implemented.
- The approved seven-stage server-authoritative progression gate is implemented for Full Stack Developer (Global) v1.
- Some candidate lifecycle acceptance, live database verification and production operations checks remain open. See `docs/PROJECT_STATUS.md`, `docs/CURRENT_BLOCKERS.md` and `docs/STAGE_PROGRESSION_GATING.md`.

Do not treat a successful local build as production certification. Real Clerk, MongoDB, security, privacy, backup/restore, monitoring and deployment checks are still required.

## Technology

- Frontend: React, JavaScript, Vite, React Router, Clerk React
- Backend: Node.js, Express, Clerk Express, Mongoose
- Database: MongoDB Atlas
- Shared contracts: JavaScript workspace package
- Roadmap visualization: React Flow

## Requirements

- Node.js 20.19 or newer
- npm
- A Clerk development application
- A MongoDB Atlas development database

## Local setup (Windows PowerShell)

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   ```

2. Edit `.env` and replace the example values:
   - `MONGODB_URI`: your development MongoDB Atlas connection string.
   - `CLERK_SECRET_KEY`: your Clerk development secret key.
   - `CLERK_PUBLISHABLE_KEY` and `VITE_CLERK_PUBLISHABLE_KEY`: your Clerk development publishable key.
   - Keep `CLIENT_ORIGIN` and `VITE_API_BASE_URL` set to the local URLs unless you intentionally change the Vite/API ports.

3. Install the exact locked dependencies:

   ```powershell
   npm ci
   ```

4. Run the client and API:

   ```powershell
   npm run dev
   ```

5. Open `http://localhost:5173`.

The Vite client runs on port 5173 and the Express API runs on port 4000 by default.

## Checks

Run from the repository root:

```powershell
npm run check
npm test
npm run build
```

The root test command runs the server unit tests. Database integration tests are separate and require explicit isolated test database configuration. They cover CareerGoal create/select/history and roadmap activity/evidence/completion behavior.

## Roadmap lifecycle integration test (optional)

The integration test writes temporary records and deletes only records carrying its unique test-run marker. It must use a dedicated disposable database named exactly `test`, never your development or production database.

Add these values to your local `.env` only after creating the isolated test database:

```dotenv
TB_TEST_MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>/test?retryWrites=true&w=majority
```

Then, in PowerShell:

```powershell
$env:TB_EXPECTED_DB_NAME = "test"
$env:TB_ALLOW_DEV_DB_LIFECYCLE_TESTS = "YES_I_ACCEPT_SCOPED_WRITES"
npm run test:lifecycle:dev --workspace apps/server
```

The test verifies the connected database name before creating fixtures. Do not paste or commit connection strings, keys or credentials.

## Published roadmap audit (read-only)

The read-only audit checks the persisted Full Stack Developer Global v1 roadmap nodes. It requires `TB_TEST_MONGODB_URI` to target the isolated database named `test`:

```powershell
$env:TALENTBRIDGE_EXPECTED_DB_NAME = "test"
node .\verify-published-nodes.mjs
```

It prints node IDs only; it does not modify database records.

## Repository structure

```text
TalentBridge/
├── apps/
│   ├── client/              # React + Vite application
│   └── server/              # Express API, models, services and tests
├── packages/
│   └── contracts/           # Shared JavaScript contracts and roadmap stage IDs
├── docs/                    # Architecture, acceptance, status and release docs
├── design-references/       # User-supplied design reference images
├── .env.example
├── .gitignore
├── package.json
└── package-lock.json
```

## Important project rules

- Do not edit the approved Full Stack Developer Global v1 curriculum or roadmap graph as part of routine lifecycle work.
- Do not reset or delete existing learner progress, evidence, milestones or progress events.
- Existing in-progress activities remain accessible when stage gating is recalculated.
- Stage N opens only after every activity in Stage N−1 is explicitly `completed`.
- Node-level prerequisite rules remain in force.
- Do not run content import/publication scripts against production.
- Keep secrets in `.env`; never commit `.env`.

## Documentation

Start with:
- `docs/PROJECT_STATUS.md`
- `docs/CURRENT_STATE.md`
- `docs/CURRENT_BLOCKERS.md`
- `docs/NEXT_STEPS.md`
- `docs/STAGE_PROGRESSION_GATING.md`
- `docs/content/README.md`
- `docs/PHASE1_ACCEPTANCE_CHECKLIST.md`
- `docs/PHASE2_ACCEPTANCE_CHECKLIST.md`
- `docs/PHASE3_ACCEPTANCE_CHECKLIST.md`
