<div align="center">

# TalentBridge

### Connect career goals to skills, evidence, and job readiness.

TalentBridge is a career-development platform that brings career discovery, role roadmaps, resume tools, project evidence, interview practice, coaching, and job matching into one workspace.

<p>
  <a href="https://ai-career-os-ten.vercel.app/" target="_blank" rel="noopener noreferrer">
<<<<<<< HEAD
    <strong>🌐 View Live Project</strong>
=======
    <strong>🌐 Live Demo- TalentBridge</strong>
>>>>>>> 48b691a (README update with ScreenShots)
  </a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-149ECA?style=for-the-badge&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 5" />
  <img src="https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB with Mongoose 9" />
  <img src="https://img.shields.io/badge/Auth-Clerk-6C47FF?style=for-the-badge&logo=clerk&logoColor=white" alt="Clerk" />
</p>

<p>
  <a href="#why-talentbridge">Why TalentBridge</a> •
  <a href="#key-features">Features</a> •
  <a href="#system-architecture">Architecture</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#getting-started-local-setup">Local Setup</a> •
  <a href="#api-overview">API</a> •
  <a href="#testing">Testing</a>
</p>

</div>

---

## Why TalentBridge

Career planning often involves disconnected tools for role discovery, skill development, resumes, project evidence, interview preparation, and job search. TalentBridge connects these workflows around a shared career profile:

**career goal → role requirements → roadmap progress → evidence → readiness and opportunities**

The application includes authenticated workspaces as well as public profile and proof-dossier pages.

## Key Features

### Career Discovery and Roadmaps

- Browse industry information, trends, roles, and published role paths.
- View interactive roadmap trees and track node progress.
- Review skill gaps and suggested next actions.

### Resume Studio and Resume Intelligence

- Create and manage resume drafts and saved versions.
- Import PDF and DOCX resumes.
- Analyze resumes against job descriptions, optimize content, and create cover letters.
- Export resumes and cover letters as PDFs.

### Evidence, Projects, and Proof

- Record and manage career evidence and project-related proof.
- Run evidence verification workflows, including GitHub repository checks.
- View portfolio readiness and share public proof dossiers.

### Assessments, Interviews, and Coaching

- Browse assessments and manage assessment attempts.
- Create interview practice sessions and review evaluations.
- Use AI-assisted career coaching, coach memory, and career chat.

### Jobs and Platform Workflows

- Browse verified jobs and use job-matching workflows.
- Explore company information and preparation plans.
- Track career outcomes.
- Use role-protected campus, employer, and platform-admin workflows.
- Open public profiles and proof dossiers without initializing the authenticated client shell.

## System Architecture

```mermaid
flowchart LR
    Browser["Browser"] --> Client["React + Vite\napps/client"]
    Client -- "Clerk session" --> Clerk["Clerk"]
    Client -- "/api/v1 and /api/chat" --> Server["Express API\napps/server"]
    Client --> Contracts["@talentbridge/contracts"]
    Server --> Contracts
    Server --> Mongo[("MongoDB\nMongoose")]
    Server --> AI["Groq and Google Gemini"]
    Server --> Docs["PDF/DOCX processing"]
    Server --> GitHub["GitHub API"]
```

## Tech Stack

| Layer | Technologies | Role |
| --- | --- | --- |
| Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4 | Client application, routes, and styling |
| UI and visualization | Lucide React, Motion, Sonner, Vaul, XYFlow | Icons, animation, feedback, drawers, and roadmap visualization |
| Backend | Node.js ES modules, Express 5 | HTTP API and server-side application logic |
| Database | MongoDB, Mongoose 9 | Application persistence and data models |
| Authentication | Clerk (`@clerk/react`, `@clerk/express`) | Client authentication and server request authentication |
| AI providers | Groq, Google Gemini | AI-backed coaching, interviews, and resume workflows |
| Shared contracts | `@talentbridge/contracts`, Zod | Shared profile, roadmap, and resume schemas and validation |
| Document processing | Mammoth, `pdf-parse`, PDFKit | DOCX/PDF extraction and PDF generation |

## Repository Structure

```text
.
├── apps/
│   ├── client/
│   │   ├── public/             # Static client assets
│   │   └── src/                # Routes, features, layouts, UI, and utilities
│   └── server/
│       ├── scripts/            # Syntax checker and test runner
│       ├── src/                # Server, routes, models, middleware, and modules
│       └── test/               # Server tests and lifecycle integration tests
├── docs/                       # API, architecture, phase, and project documentation
├── packages/
│   └── contracts/              # Shared schemas, constants, and validation
├── .env.example                # Environment variable template
├── package.json                # npm workspaces and root scripts
└── vercel.json                 # SPA rewrite configuration
```

## Getting Started (Local Setup)

### Prerequisites

- Node.js `>=20.19.0` and npm.
- MongoDB, either a local instance or an Atlas connection string.
- A Clerk application for authenticated client and API flows.
- Groq and/or Google Gemini API credentials for AI-backed features.

MongoDB is required by server environment validation. Clerk keys are needed for authenticated flows; public pages can render without the authenticated client shell. AI keys are needed only for workflows that call an AI provider.

### Quick Start

1. Clone the repository and enter its root:

   ```sh
   git clone <repository-url>
   cd <repository-directory>
   ```

2. Install the monorepo dependencies:

   ```sh
   npm install
   ```

3. Create a root `.env` file:

   ```sh
   cp .env.example .env
   ```

   In PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

4. Configure the environment variables in `.env`. Never commit `.env` or paste secret values into source control.

   | Variable | Required? | Purpose / default |
   | --- | --- | --- |
   | `MONGODB_URI` | Yes | MongoDB connection string; server configuration requires a non-empty value. |
   | `CLERK_PUBLISHABLE_KEY` | For authenticated API flows | Server-side Clerk publishable key. |
   | `CLERK_SECRET_KEY` | For authenticated API flows | Server-side Clerk secret key. |
   | `VITE_CLERK_PUBLISHABLE_KEY` | For authenticated client routes | Client-visible Clerk publishable key. |
   | `CLERK_WEBHOOK_SECRET` | If using the Clerk webhook | Verifies incoming webhook requests. |
   | `GEMINI_API_KEY` | Optional | Enables Gemini-backed AI workflows. |
   | `GROQ_API_KEY` | Optional | Enables Groq-backed AI workflows. |
   | `GROQ_MODEL` | Optional | Groq model override; defaults to `llama-3.3-70b-versatile`. |
   | `PORT` | Optional | API listening port; defaults to `4000`. |
   | `CLIENT_ORIGIN` | Optional | Allowed client origin; defaults to `http://localhost:5173`. |
   | `NODE_ENV` | Optional | Runtime environment; defaults to `development`. |
   | `APP_URL` | Optional | Application URL used to resolve Clerk authorized origins. |
   | `SHARED_APP_URL` | Optional | Additional application URL used to resolve Clerk authorized origins. |
   | `CLERK_AUTHORIZED_PARTIES` | Optional | Additional Clerk authorized-party origins. |
   | `VITE_API_BASE_URL` | Optional | Client API base URL; template value is `http://localhost:4000/api/v1`. |
   | `GITHUB_TOKEN` | Optional | Token used for GitHub evidence/repository checks. |
   | `CLOUDINARY_CLOUD_NAME` | Optional | Parsed by server configuration; no Cloudinary runtime call site is currently wired. |
   | `CLOUDINARY_API_KEY` | Optional | Parsed by server configuration; no Cloudinary runtime call site is currently wired. |
   | `CLOUDINARY_API_SECRET` | Optional | Parsed by server configuration; no Cloudinary runtime call site is currently wired. |

   The integration tests also read `TB_TEST_MONGODB_URI` from the test process environment. Set it to a dedicated, isolated test database before running those tests. This test variable is not currently listed in `.env.example`.

5. Start both the client and API from the repository root:

   ```sh
   npm run dev
   ```

   - Web client: <http://localhost:5173>
   - API server: <http://localhost:4000>
   - Versioned API: `/api/v1`
   - Chat API: `/api/chat`

   Vite proxies local `/api` requests to the API server.

## Available Scripts

Run root commands from the repository root. Workspace commands can also be run with `--workspace`.

### Root Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the API and Vite client together. |
| `npm run start` | Starts the API server. |
| `npm run build` | Builds the client to `apps/client/dist`. |
| `npm test` | Runs the full server and client suite, including database integration tests. |
| `npm run test:unit` | Runs hermetic server and client tests without requiring MongoDB. |
| `npm run check:server` | Runs the server syntax checker. |
| `npm run lint` | Alias for `npm run check:server`; no separate lint-rule suite is configured. |
| `npm run check` | Runs the server syntax check followed by the client build. |

### Client Workspace (`apps/client`)

| Command | Description |
| --- | --- |
| `npm run dev --workspace apps/client` | Starts Vite on `localhost:5173`. |
| `npm run build --workspace apps/client` | Builds the production client bundle. |
| `npm run preview --workspace apps/client` | Previews the build on `127.0.0.1`. |

### Server Workspace (`apps/server`)

| Command | Description |
| --- | --- |
| `npm run dev --workspace apps/server` | Starts the API in Node watch mode. |
| `npm run start --workspace apps/server` | Starts the API without watch mode. |
| `npm run check --workspace apps/server` | Checks JavaScript syntax in server source, tests, scripts, and shared contracts. |
| `npm run test --workspace apps/server` | Runs hermetic server tests only. |
| `npm run test:lifecycle:dev --workspace apps/server` | Runs the roadmap lifecycle integration test; requires `TB_TEST_MONGODB_URI`. |
| `npm run seed:industries --workspace apps/server` | Runs the industry seed script. |
| `npm run seed:catalog:all --workspace apps/server` | Runs the full industry catalogue publication script. |
| `npm run bootstrap:admin --workspace apps/server` | Runs the platform-admin bootstrap script. |
| `npm run import:role-path:full-stack-draft --workspace apps/server` | Imports the full-stack developer draft role path. |
| `npm run publish:role-path:full-stack-v1 --workspace apps/server` | Publishes the full-stack developer v1 role path. |
| `npm run verify:role-path:full-stack-v1 --workspace apps/server` | Verifies the full-stack developer v1 publication. |

> **Database notice:** Seed, bootstrap, import, and publish scripts may write to the database selected by `MONGODB_URI`. Confirm the target database before running them.

## API Overview

The Express application mounts versioned routes under `/api/v1`. Most application routes require Clerk authentication; health checks and designated public profile/dossier routes are exceptions. The separate chat router is mounted at `/api/chat`.

| Domain | Route groups |
| --- | --- |
| Health | `/health/live`, `/health/ready` |
| Account and profile | `/me`, `/profile`, `/onboarding`, `/account` |
| Career discovery | `/industries`, `/industry-trends`, `/roles`, `/career-goals` |
| Roadmaps and readiness | `/roadmaps`, `/skill-gaps`, `/next-best-action` |
| Resume Studio | `/resumes` — import, versions, PDF export, job-description analysis, optimization, and cover letters |
| Evidence and proof | `/evidence`, `/proof-dossiers`, verified job applications |
| Assessments and interviews | `/assessments`, `/interviews` |
| Coaching and chat | `/coach` under `/api/v1`; `/api/chat` |
| Jobs and outcomes | `/jobs/verified`, `/job-matcher`, `/outcomes` |
| Campus, employer, and administration | `/campus`, `/employer`, `/admin` |
| Public profile data | `/public/profiles/:handle`, `/proof-dossiers/public/:handle` |
| Clerk webhook | `/api/v1/webhooks/clerk` |

The paths in the table are relative to `/api/v1`, except `/api/chat` and the Clerk webhook, which are shown as mounted. For exact methods, schemas, and responses, consult the server route implementation and API documentation in `docs/`.

## Testing

Run the full server and client test suites, including database integration tests:

```sh
npm test
```

The full suite requires a local test MongoDB. The database integration tests require `NODE_ENV=development`, `TB_TEST_MONGODB_URI` and `MONGODB_URI` pointing to the `test` database, `TB_EXPECTED_DB_NAME=test`, and the explicit `TB_ALLOW_DEV_DB_LIFECYCLE_TESTS=YES_I_ACCEPT_SCOPED_WRITES` and `TB_ALLOW_DEV_DB_PROJECT_TESTS=YES_I_ACCEPT_SCOPED_WRITES` confirmations.

Run the hermetic server and client tests without MongoDB:

```sh
npm run test:unit
```

The root `test:unit` command discovers `.test.js` and `.test.mjs` files in server source, `apps/server/test`, and client source, excluding the database integration tests.

Run only the server hermetic tests:

```sh
npm run test --workspace apps/server
```

Run both lifecycle integration tests after setting the database integration environment variables above:

```sh
node --test apps/server/test/integration/career-goal.lifecycle.test.js apps/server/test/integration/roadmap.lifecycle.test.js
```

The `test:lifecycle:dev` workspace script runs the roadmap lifecycle test only.

Run the syntax check:

```sh
npm run check:server
```

## UI Preview

The repository includes audit screenshots under [`docs/audit-screenshots/`](./docs/audit-screenshots/).

| Landing and Navigation | User Dashboard |
| :---: | :---: |
| ![Landing page desktop screenshot](./docs/audit-screenshots/landing-page.png) | ![User Dashboard desktop screenshot](./docs/audit-screenshots/user-dashboard.png) |

| Resume Studio | Industry Role Marketplace |
| :---: | :---: |
| ![Resume Studio desktop screenshot](./docs/audit-screenshots/resume-studio.png) | ![Industry Role Marketplace desktop screenshot](./docs/audit-screenshots/industry-role-marketplace.png) |

| Company Directory | Assessments |
| :---: | :---: |
| ![Company Directory desktop screenshot](./docs/audit-screenshots/company-directory.png) | ![Assessments desktop screenshot](./docs/audit-screenshots/assessment.png) |

## Contributing and License

- **Contributing:** Keep changes focused, include relevant tests or documentation updates, and run the applicable tests and syntax check before submitting a pull request. Never commit `.env` files or credentials.
- **License:** No `LICENSE` file is currently present in the repository. Confirm licensing terms with the project maintainers before redistributing or reusing this code.
