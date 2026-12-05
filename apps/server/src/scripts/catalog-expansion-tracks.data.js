/**
 * TalentBridge Multi-Industry Catalog Expansion — 10 Complete 6-Stage Career Tracks (Pure JS)
 *
 * Covers all 8 Blueprint v2 industries (alongside existing `full-stack-developer` = 11 total):
 *  1. software-engineering    -> backend-engineer, frontend-engineer (+ existing full-stack-developer)
 *  2. data-science            -> data-scientist, data-analyst
 *  3. artificial-intelligence -> ai-ml-engineer
 *  4. cybersecurity           -> cybersecurity-analyst
 *  5. cloud-engineering       -> cloud-engineer
 *  6. devops                  -> devops-engineer
 *  7. product-management      -> product-manager
 *  8. ui-ux-design            -> ui-ux-designer
 */

import {
  CATALOG_OWNER_APPROVER_ID,
  CATALOG_REVIEW_DATE,
  CATALOG_REVIEWER_ID,
} from './catalog-expansion-trends.data.js';

function baseRef(title, publisher, url) {
  return {
    title,
    publisher,
    url,
    checkedAt: CATALOG_REVIEW_DATE,
  };
}

function roadmapRef(title, publisher, url, usageNotes = '') {
  return {
    title,
    publisher,
    url,
    checkedAt: CATALOG_REVIEW_DATE,
    usageBasis: 'Published industry curriculum benchmark',
    usageNotes,
  };
}

function buildSkill(skillId, name, category, aliases, refTuple) {
  return {
    skillId,
    normalizedName: name.toLowerCase(),
    name,
    aliases,
    category,
    lifecycle: 'published',
    contentVersion: 1,
    sourceReferences: [baseRef(refTuple[0], refTuple[1], refTuple[2])],
  };
}

function buildTrack(spec) {
  const {
    prefix,
    roleId,
    title,
    aliases,
    industryId,
    summary,
    entryProfile,
    targetOutcomes,
    roleOverview,
    primaryRef,
    secondaryRef,
    skills, // 14 items: [skillId, name, category, aliases, requirementType, priority, evidenceExpectation]
    stages, // 6 items: { stageId, title, description, outcome, nodes: [{ code, nodeType, title, description, skillId, minHours, maxHours, evidenceType, evidenceDesc }] }
  } = spec;

  const rRef1 = roadmapRef(primaryRef[0], primaryRef[1], primaryRef[2], `${title} curriculum reference`);
  const rRef2 = roadmapRef(secondaryRef[0], secondaryRef[1], secondaryRef[2], `${title} applied competency guide`);
  const bRef1 = baseRef(primaryRef[0], primaryRef[1], primaryRef[2]);
  const bRef2 = baseRef(secondaryRef[0], secondaryRef[1], secondaryRef[2]);

  const skillDocs = skills.map(([skillId, name, category, skillAliases]) =>
    buildSkill(skillId, name, category, skillAliases, primaryRef),
  );

  const requirementDocs = skills.map(([skillId, _name, _category, _aliases, requirementType, priority, evidenceExpectation]) => ({
    roleId,
    skillId,
    requirementType,
    priority,
    evidenceExpectation,
    sourceReferences: [bRef1],
  }));

  const nodes = [];
  const stageDefinitions = [];
  const stageNodeMatrix = [];

  for (const stage of stages) {
    const stageNodeIds = [];
    for (const item of stage.nodes) {
      const nodeId = `${prefix}_${item.code}`.toUpperCase();
      stageNodeIds.push(nodeId);
      nodes.push({
        nodeId,
        nodeType: item.nodeType,
        title: item.title,
        description: item.description,
        availability: 'available',
        specialization: item.specialization || '',
        skillId: item.skillId || null,
        effortEstimate: {
          status: 'known',
          min: item.minHours,
          max: item.maxHours,
          unit: 'hours',
          assumptions: 'Estimated focused practice and artifact creation time for a motivated learner.',
        },
        requiredEvidence: [
          {
            evidenceType: item.evidenceType || (item.nodeType === 'project' ? 'artifact_reference' : 'self_report'),
            description: item.evidenceDesc,
            required: true,
          },
        ],
        completionValidator: {
          status: 'configured',
          validatorKey: 'evidence_submission',
          version: 1,
          config: { minimumEvidenceCount: 1 },
        },
        verificationPolicy: {
          status: 'not_required',
          method: null,
          version: null,
          policyRef: null,
        },
        sourceReferences: [rRef1, rRef2],
        contentReviewStatus: 'approved',
        reviewerClerkUserId: CATALOG_REVIEWER_ID,
        reviewedAt: CATALOG_REVIEW_DATE,
      });
    }
    stageNodeMatrix.push(stageNodeIds);
    stageDefinitions.push({
      stageId: stage.stageId,
      title: stage.title,
      description: stage.description,
      outcome: stage.outcome,
      nodeIds: stageNodeIds,
    });
  }

  // Construct strictly acyclic DAG edges flowing from Stage 1 -> Stage 2 -> ... -> Stage 6
  const edges = [];
  let edgeCounter = 1;
  const addEdge = (sourceNodeId, targetNodeId, edgeType, rationale) => {
    const edgeId = `${prefix}_E${String(edgeCounter).padStart(2, '0')}`;
    edgeCounter += 1;
    const edge = {
      edgeId,
      sourceNodeId,
      targetNodeId,
      edgeType,
      prerequisiteState: edgeType === 'required_prerequisite' ? 'completed' : null,
      rationale,
      sourceReferences: [rRef1],
      contentReviewStatus: 'approved',
      reviewerClerkUserId: CATALOG_REVIEWER_ID,
      reviewedAt: CATALOG_REVIEW_DATE,
    };
    edges.push(edge);
  };

  // Stage 1 internal progression (0 -> 1 -> 2)
  const [s1, s2, s3, s4, s5, s6] = stageNodeMatrix;
  addEdge(s1[0], s1[1], 'sequence', 'Foundational concepts prepare the learner for core workflow mechanics.');
  addEdge(s1[1], s1[2], 'recommended_dependency', 'Tooling practice builds directly on core fundamentals.');

  // Stage 1 -> Stage 2
  addEdge(s1[0], s2[0], 'required_prerequisite', 'Core domain fluency depends on Stage 1 foundations.');
  addEdge(s1[2], s2[1], 'required_prerequisite', 'Core tooling workflows require Stage 1 practical setup.');
  addEdge(s1[1], s2[2], 'required_prerequisite', 'Intermediate domain rigor requires Stage 1 core skills.');
  addEdge(s2[0], s2[2], 'recommended_dependency', 'Combining core craft and engineering patterns deepens mastery.');

  // Stage 2 -> Stage 3
  addEdge(s2[0], s3[0], 'required_prerequisite', 'Systems workflows require Stage 2 core competency.');
  addEdge(s2[1], s3[1], 'required_prerequisite', 'Applied architecture builds directly on Stage 2 tools.');
  addEdge(s3[0], s3[2], 'required_prerequisite', 'Applied project integrates Stage 3 system building blocks.');
  addEdge(s3[1], s3[2], 'required_prerequisite', 'Applied project requires Stage 3 design and execution practice.');

  // Stage 3 -> Stage 4
  addEdge(s3[2], s4[0], 'required_prerequisite', 'Production hardening builds on an implemented Stage 3 project.');
  addEdge(s2[2], s4[1], 'required_prerequisite', 'Diagnostic self-check validates Stage 2 and Stage 3 proficiency.');
  addEdge(s3[0], s4[2], 'recommended_dependency', 'Operational instrumentation pairs with system architecture.');

  // Stage 4 -> Stage 5
  addEdge(s4[0], s5[0], 'required_prerequisite', 'Capstone proof requires production quality and testing rigor.');
  addEdge(s4[2], s5[0], 'required_prerequisite', 'Capstone integrates operational and reliability tooling.');
  addEdge(s5[0], s5[1], 'required_prerequisite', 'Architecture defense validates genuine ownership of the capstone.');
  addEdge(s4[1], s5[1], 'recommended_dependency', 'Passing the core skill check strengthens capstone defense depth.');

  // Stage 5 -> Stage 6
  addEdge(s5[0], s6[0], 'produces_evidence', 'Verified capstone artifacts anchor technical interview walkthroughs.');
  addEdge(s5[1], s6[0], 'required_prerequisite', 'Mock interview readiness follows validated capstone defense.');
  addEdge(s5[0], s6[1], 'produces_evidence', 'Published capstone portfolio provides concrete proof for hiring loops.');
  addEdge(s6[0], s6[1], 'required_prerequisite', 'Job readiness synthesis follows passing mock interview rehearsal.');

  return {
    roleId,
    industryId,
    role: {
      roleId,
      slug: roleId,
      title,
      aliases,
      industryIds: [industryId],
      summary,
      lifecycle: 'published',
      contentVersion: 1,
      publishedPathVersion: 1,
      sourceReferences: [{ ...bRef1, usageNotes: `${title} role definition` }, { ...bRef2, usageNotes: 'Curriculum scope' }],
      reviewedAt: CATALOG_REVIEW_DATE,
    },
    pathVersion: {
      roleId,
      version: 1,
      status: 'published',
      entryProfile,
      targetOutcomes,
      sourceReferences: [bRef1, bRef2],
      reviewStatus: 'approved',
      reviewedAt: CATALOG_REVIEW_DATE,
      publishedAt: CATALOG_REVIEW_DATE,
    },
    skills: skillDocs,
    requirements: requirementDocs,
    roadmapDefinition: {
      roleId,
      graphVersion: 1,
      geographyScope: 'global',
      geographyCode: null,
      schemaVersion: 1,
      status: 'published',
      reviewStatus: 'approved',
      validationStatus: 'passed',
      sourceReferences: [rRef1, rRef2],
      stageDefinitions,
      roleOverview,
      changeSummary: `Initial published v1 6-stage career roadmap for ${title}.`,
      createdByClerkUserId: CATALOG_REVIEWER_ID,
      reviewerClerkUserId: CATALOG_REVIEWER_ID,
      ownerApprovedByClerkUserId: CATALOG_OWNER_APPROVER_ID,
      reviewedAt: CATALOG_REVIEW_DATE,
      validatedAt: CATALOG_REVIEW_DATE,
      approvedAt: CATALOG_REVIEW_DATE,
      publishedAt: CATALOG_REVIEW_DATE,
      supersedesDefinitionId: null,
    },
    nodes,
    edges,
  };
}

export const CATALOG_EXPANSION_TRACKS = Object.freeze([
  // =========================================================================
  // 1. SOFTWARE ENGINEERING — Backend Engineer
  // =========================================================================
  buildTrack({
    prefix: 'BE',
    roleId: 'backend-engineer',
    title: 'Backend Engineer',
    aliases: ['Backend Developer', 'API Engineer', 'Server-Side Engineer'],
    industryId: 'software-engineering',
    summary: 'Design reliable APIs, relational and NoSQL data stores, authentication boundaries, and scalable server architectures.',
    entryProfile: 'Learners with basic programming familiarity ready to build production-grade APIs, database schemas, and resilient server systems.',
    targetOutcomes: [
      'Architect REST APIs with strict input validation, idempotency, and clean error contracts',
      'Model relational and document databases with compound indexes and transactional integrity',
      'Implement distributed rate limiting, caching, observability, and automated integration tests',
    ],
    roleOverview: {
      headline: 'What does the Backend Engineer path cover?',
      summary: 'From HTTP and database design to distributed caching, security boundaries, and production API operations.',
      suitsIf: [
        'You enjoy data modeling, API contracts, performance tuning, and server architecture',
        'You like debugging concurrency, query plans, and authentication edge cases',
      ],
      considerations: [
        'Expect deep focus on reliability, security invariants, and non-visual system behavior',
      ],
      scopeNote: 'Global v1 track aligned with Node.js/SQL/NoSQL backend engineering expectations.',
    },
    primaryRef: ['Node.js Official Documentation', 'OpenJS Foundation', 'https://nodejs.org/en/docs'],
    secondaryRef: ['PostgreSQL Official Documentation', 'PostgreSQL Global Development Group', 'https://www.postgresql.org/docs/'],
    skills: [
      ['nodejs', 'Node.js', 'backend', ['Node', 'Node.js Runtime'], 'core', 1, 'Build non-blocking HTTP services and structured backend modules'],
      ['rest-apis', 'REST API Design', 'backend', ['REST', 'HTTP APIs'], 'core', 1, 'Design versioned REST endpoints with validation and proper HTTP semantics'],
      ['sql', 'SQL & Relational Databases', 'database', ['PostgreSQL', 'Relational SQL'], 'core', 1, 'Write normalized schemas, joins, indexes, and transactional queries'],
      ['mongodb', 'MongoDB & NoSQL Modeling', 'database', ['Mongoose', 'Document DB'], 'core', 2, 'Design indexed document collections and atomic multi-document writes'],
      ['authentication-security', 'Auth & API Security', 'security', ['JWT', 'OAuth2', 'RBAC'], 'core', 2, 'Enforce server-side auth, tenant scoping, and OWASP API defenses'],
      ['caching-redis', 'Caching & Redis', 'systems', ['Redis', 'Cache Invalidation'], 'important', 2, 'Implement TTL caching, rate-limit counters, and cache-aside patterns'],
      ['async-queues', 'Background Jobs & Queues', 'systems', ['Message Queues', 'Workers'], 'important', 3, 'Offload long-running tasks with idempotent retries and dead-letter handling'],
      ['backend-testing', 'API & Integration Testing', 'quality', ['Unit Testing', 'Supertest'], 'core', 2, 'Write hermetic unit and negative-path authorization integration tests'],
      ['docker', 'Docker & Containers', 'devops', ['Containerization', 'Dockerfile'], 'important', 3, 'Package backend services into reproducible multi-stage containers'],
      ['observability-logging', 'Logging & Observability', 'operations', ['Structured Logs', 'Metrics'], 'important', 3, 'Instrument request correlation IDs, latency metrics, and health probes'],
      ['system-design', 'Backend System Design', 'architecture', ['Distributed Systems', 'Scalability'], 'important', 3, 'Reason clearly about throughput, consistency, partitioning, and bottlenecks'],
      ['git', 'Git & Code Review', 'workflow', ['GitHub', 'Version Control'], 'core', 1, 'Maintain clean commit history, pull requests, and release workflows'],
      ['graphql-apis', 'GraphQL Fundamentals', 'backend', ['GraphQL'], 'optional', 4, 'Understand schema-first querying and N+1 dataloader mitigation'],
      ['ci-cd-pipelines', 'CI/CD Automation', 'devops', ['GitHub Actions'], 'optional', 4, 'Automate syntax checks, tests, and safe deployments on every push'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Server & HTTP Foundations',
        description: 'Master HTTP semantics, runtime concurrency, and clean backend project structure.',
        outcome: 'Build and version a structured HTTP API server with clean error contracts.',
        nodes: [
          { code: 'HTTP_REST', nodeType: 'skill', title: 'HTTP Protocol & REST Contract Design', description: 'Master status codes, idempotency, pagination, and versioned REST contracts.', skillId: 'rest-apis', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Document REST API conventions and error envelopes for a sample service.' },
          { code: 'NODE_RUNTIME', nodeType: 'skill', title: 'Node.js Event Loop & Async Patterns', description: 'Build non-blocking I/O flows, graceful shutdowns, and strict error propagation.', skillId: 'nodejs', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share an async server module handling timeouts and structured errors.' },
          { code: 'GIT_WORKFLOW', nodeType: 'technology', title: 'Git Branching & Reproducible Environments', description: 'Use environment schemas, lockfiles, and clean pull-request workflows.', skillId: 'git', minHours: 4, maxHours: 8, evidenceType: 'self_report', evidenceDesc: 'Confirm clean Git branching and environment validation setup.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Data Modeling & Persistence',
        description: 'Model relational and NoSQL data stores for integrity and query performance.',
        outcome: 'Design indexed schemas with safe transactional writes.',
        nodes: [
          { code: 'SQL_MODELING', nodeType: 'skill', title: 'Relational Schema Design & SQL Indexing', description: 'Normalize tables, write window queries, and inspect EXPLAIN query plans.', skillId: 'sql', minHours: 12, maxHours: 20, evidenceType: 'self_report', evidenceDesc: 'Submit SQL schema DDL and indexed query explanations.' },
          { code: 'NOSQL_PATTERNS', nodeType: 'technology', title: 'MongoDB Aggregation & Strict Schemas', description: 'Apply compound indexes, atomic transactions, and schema strictness.', skillId: 'mongodb', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Show indexed document models with strict validation rules.' },
          { code: 'API_SECURITY', nodeType: 'skill', title: 'Authentication, RBAC & IDOR Defense', description: 'Implement token verification, owner-scoped queries, and mass-assignment guards.', skillId: 'authentication-security', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document auth middleware and tenant-isolation checks.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Caching, Queues & Applied Service',
        description: 'Scale read/write workloads with caching, background workers, and a real API build.',
        outcome: 'Ship an authenticated, cached backend service with background processing.',
        nodes: [
          { code: 'REDIS_CACHE', nodeType: 'technology', title: 'Caching Strategies & Distributed Rate Limits', description: 'Design TTL caching, cache invalidation, and distributed abuse throttling.', skillId: 'caching-redis', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Explain cache key design and distributed rate-limit policy.' },
          { code: 'ASYNC_WORKERS', nodeType: 'skill', title: 'Idempotent Background Jobs & Retries', description: 'Handle webhooks and async tasks safely with backoff and idempotency keys.', skillId: 'async-queues', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Outline an idempotent worker flow with retry boundaries.' },
          { code: 'PROJ_API_CORE', nodeType: 'project', title: 'Build a Multi-Tenant REST API Service', description: 'Ship a production-structured API with auth, indexed persistence, rate limiting, and OpenAPI docs.', skillId: 'rest-apis', minHours: 18, maxHours: 30, evidenceType: 'artifact_reference', evidenceDesc: 'Link a GitHub repository implementing the authenticated REST API service.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Testing, Containers & Observability',
        description: 'Harden backend services with automated tests, container packaging, and production telemetry.',
        outcome: 'Verify API correctness and operational readiness automatically.',
        nodes: [
          { code: 'TEST_SUITE', nodeType: 'skill', title: 'Hermetic Unit & Negative-Path API Testing', description: 'Test business logic, validation failures, and cross-user 403/404 isolation.', skillId: 'backend-testing', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Share test coverage notes covering happy and negative authorization paths.' },
          { code: 'ASSESS_BACKEND', nodeType: 'assessment', title: 'Backend API & Database Self-Check', description: 'Pass objective checks on Node.js, HTTP semantics, indexing, and API security.', skillId: 'nodejs', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Backend Engineering skill self-check.' },
          { code: 'DOCKER_OBS', nodeType: 'technology', title: 'Container Packaging & Health Observability', description: 'Build multi-stage Docker images with liveness/readiness probes and structured logs.', skillId: 'docker', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document Dockerfile setup and `/health/live` vs `/health/ready` checks.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Capstone System & Architecture Defense',
        description: 'Deliver a scalable backend capstone and defend your architectural trade-offs.',
        outcome: 'Earn verified portfolio proof of end-to-end backend ownership.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Production-Ready Backend Capstone System', description: 'Build and deploy a scalable backend with transactions, caching, queues, and CI tests.', skillId: 'system-design', minHours: 25, maxHours: 40, evidenceType: 'artifact_reference', evidenceDesc: 'Submit a live GitHub repo and deployment proof for the backend capstone.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Capstone Architecture & Ownership Defense', description: 'Defend data modeling, scaling bottlenecks, and security boundaries in your capstone.', skillId: 'system-design', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured architecture and debugging ownership defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Synthesize backend system design, debugging fluency, and verified portfolio evidence.',
        outcome: 'Enter backend engineering interviews with concrete, defended proof.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Backend Technical & System Design Mock', description: 'Practice API design, database scaling, and incident triage under structured rubric feedback.', skillId: 'system-design', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock backend technical interview session.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Backend Portfolio & Application Readiness', description: 'Align resume evidence, GitHub repositories, and system-design case studies for backend hiring.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified portfolio links and role-tailored resume readiness.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 2. SOFTWARE ENGINEERING — Frontend Engineer
  // =========================================================================
  buildTrack({
    prefix: 'FE',
    roleId: 'frontend-engineer',
    title: 'Frontend Engineer',
    aliases: ['Frontend Developer', 'UI Engineer', 'React Engineer'],
    industryId: 'software-engineering',
    summary: 'Craft accessible, high-performance web applications with modern React, design systems, state architecture, and browser optimization.',
    entryProfile: 'Builders aiming to master semantic web standards, React component architecture, accessibility, and 60fps UI performance.',
    targetOutcomes: [
      'Build accessible, responsive interfaces meeting WCAG 2.2 AA standards',
      'Architect predictable client state, async data fetching, and error boundaries in React',
      'Optimize Core Web Vitals, bundle sizes, and end-to-end browser test coverage',
    ],
    roleOverview: {
      headline: 'What does the Frontend Engineer path cover?',
      summary: 'Master modern JavaScript, CSS layout systems, React architecture, accessibility, performance, and UI testing.',
      suitsIf: [
        'You care deeply about interaction craft, visual polish, and snappy user interfaces',
        'You enjoy bridging design systems with clean component engineering',
      ],
      considerations: [
        'Requires balancing visual fidelity, keyboard accessibility, and async state complexity',
      ],
      scopeNote: 'Global v1 track aligned with React, Tailwind/CSS, Accessibility, and Web Performance.',
    },
    primaryRef: ['React Official Documentation', 'Meta Open Source', 'https://react.dev/'],
    secondaryRef: ['web.dev Core Web Vitals & Performance', 'Google Chrome Developers', 'https://web.dev/articles/vitals'],
    skills: [
      ['html-css', 'Semantic HTML & Modern CSS', 'frontend', ['HTML5', 'CSS Grid', 'Flexbox'], 'core', 1, 'Build responsive, semantic layouts without overflow or specificity hacks'],
      ['javascript', 'Modern JavaScript (ES6+)', 'frontend', ['JS', 'Async JS', 'DOM'], 'core', 1, 'Master closures, event loop, Promises, modules, and immutable state'],
      ['react', 'React Component Architecture', 'frontend', ['React.js', 'Hooks'], 'core', 1, 'Design composable components, hooks, effect cleanups, and error boundaries'],
      ['tailwindcss', 'Tailwind CSS & Design Tokens', 'frontend', ['CSS Variables', 'Design Tokens'], 'core', 2, 'Implement consistent themed component systems with light/dark support'],
      ['web-accessibility', 'Web Accessibility (WCAG 2.2)', 'frontend', ['a11y', 'ARIA', 'Keyboard Nav'], 'core', 2, 'Ensure keyboard focus flows, semantic landmarks, and readable contrast'],
      ['state-management', 'Client & Server State Sync', 'frontend', ['State Architecture', 'Data Fetching'], 'core', 2, 'Eliminate race conditions, stale state, and request waterfalls'],
      ['web-performance', 'Web Performance & Core Web Vitals', 'frontend', ['CLS', 'LCP', 'Compositor'], 'important', 2, 'Prevent layout shift, code-split routes, and keep animations GPU-composited'],
      ['frontend-testing', 'Component & E2E Testing', 'quality', ['Playwright', 'Testing Library'], 'core', 2, 'Test user journeys, form validation, and edge states reliably'],
      ['browser-security', 'Frontend Security & XSS Hygiene', 'security', ['CSP', 'XSS', 'Safe URLs'], 'important', 3, 'Prevent XSS, unsafe URL injection, and client secret exposure'],
      ['api-integration', 'REST & Auth Client Integration', 'frontend', ['Fetch API', 'Error Handling'], 'core', 2, 'Handle retries, abort signals, optimistic updates, and typed error codes'],
      ['build-tooling', 'Vite & Frontend Bundling', 'tooling', ['Vite', 'ESM', 'Bundle Analysis'], 'important', 3, 'Configure clean builds, environment boundaries, and asset optimization'],
      ['git', 'Git & Code Review', 'workflow', ['GitHub', 'Version Control'], 'core', 1, 'Collaborate cleanly with atomic PRs and visual regression reviews'],
      ['design-systems', 'Reusable Design Systems', 'design', ['Component Library'], 'important', 3, 'Ship documented primitives with predictable variants and slots'],
      ['progressive-web-apps', 'Responsive & Offline UX', 'frontend', ['PWA', 'Mobile UX'], 'optional', 4, 'Ensure crisp mobile ergonomics and resilient offline feedback'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Web Standards & JavaScript Mastery',
        description: 'Build rock-solid foundations in semantic HTML, modern CSS layout, and async JavaScript.',
        outcome: 'Create responsive, accessible interfaces powered by clean ES6+ JavaScript.',
        nodes: [
          { code: 'HTML_CSS_GRID', nodeType: 'skill', title: 'Semantic HTML, Flexbox & CSS Grid', description: 'Craft responsive layouts with `minmax`, container flow, and semantic landmarks.', skillId: 'html-css', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Demonstrate responsive multi-column layouts without horizontal overflow.' },
          { code: 'JS_ASYNC_CORE', nodeType: 'skill', title: 'JavaScript Event Loop, Closures & Fetch', description: 'Master microtasks, AbortController, immutability, and safe HTTP error handling.', skillId: 'javascript', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Share an async data-fetching module with clean cancellation handling.' },
          { code: 'TAILWIND_TOKENS', nodeType: 'technology', title: 'Design Tokens & Themed Styling', description: 'Structure semantic light/dark color tokens and consistent spacing scales.', skillId: 'tailwindcss', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Document theme tokens and responsive styling utilities.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · React Architecture & State Flow',
        description: 'Master React rendering behavior, custom hooks, and resilient API integration.',
        outcome: 'Build modular React features with clean derived state and zero race conditions.',
        nodes: [
          { code: 'REACT_HOOKS', nodeType: 'skill', title: 'React Reconciliation, Hooks & Boundaries', description: 'Use stable keys, effect cleanups, refs vs state, and Error Boundaries.', skillId: 'react', minHours: 14, maxHours: 22, evidenceType: 'self_report', evidenceDesc: 'Show reusable React hooks and error-boundary patterns.' },
          { code: 'STATE_SYNC', nodeType: 'technology', title: 'Async Data Caching & State Synchronization', description: 'Eliminate request waterfalls and synchronize client views after mutations.', skillId: 'state-management', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Describe state refresh and optimistic-update architecture.' },
          { code: 'A11Y_WCAG', nodeType: 'skill', title: 'WCAG 2.2 Accessibility & Keyboard UX', description: 'Build keyboard-accessible dialogs, forms, focus management, and contrast checks.', skillId: 'web-accessibility', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Audit a UI flow for keyboard navigation and screen-reader semantics.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Design Systems & Applied Web App',
        description: 'Assemble reusable UI primitives and ship a complete interactive web application.',
        outcome: 'Deliver a polished, responsive multi-view React application.',
        nodes: [
          { code: 'DESIGN_SYS', nodeType: 'technology', title: 'Component Primitives & Design System Craft', description: 'Create accessible buttons, drawers, skeletons, and form controls.', skillId: 'design-systems', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Publish reusable UI primitive inventory and state matrix.' },
          { code: 'BROWSER_SEC', nodeType: 'skill', title: 'Client Security, XSS Defense & Auth Flows', description: 'Validate untrusted URLs, keep secrets server-side, and guard protected routes.', skillId: 'browser-security', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Document client-side XSS and token-boundary safeguards.' },
          { code: 'PROJ_UI_APP', nodeType: 'project', title: 'Build a Responsive Interactive Dashboard', description: 'Ship a multi-screen React dashboard with real API filtering, drawers, and empty/error states.', skillId: 'react', minHours: 18, maxHours: 28, evidenceType: 'artifact_reference', evidenceDesc: 'Link a GitHub repository and live preview of your interactive dashboard.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Performance, Testing & Quality',
        description: 'Optimize rendering speed, prevent CLS, and verify journeys automatically.',
        outcome: 'Measure and defend frontend performance and reliability.',
        nodes: [
          { code: 'PERF_VITALS', nodeType: 'skill', title: 'Core Web Vitals & GPU-Only Motion', description: 'Optimize LCP/CLS, lazy-load heavy routes, and animate transform/opacity only.', skillId: 'web-performance', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Share before/after Lighthouse or bundle-optimization notes.' },
          { code: 'ASSESS_FRONTEND', nodeType: 'assessment', title: 'Frontend React, JS & CSS Self-Check', description: 'Pass objective checks on React hooks, JavaScript async, CSS layout, and accessibility.', skillId: 'react', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Frontend Engineering skill self-check.' },
          { code: 'E2E_TESTING', nodeType: 'technology', title: 'Unit & End-to-End Browser Verification', description: 'Automate critical form, navigation, and responsive UI assertions.', skillId: 'frontend-testing', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Document automated test suite covering key user flows.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Capstone Product & Ownership Defense',
        description: 'Build an enterprise-grade frontend application and defend your engineering choices.',
        outcome: 'Establish portfolio-grade proof of production frontend craft.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Production Frontend Application Capstone', description: 'Deliver a live themed React application with WCAG compliance, zero CLS, and E2E tests.', skillId: 'web-performance', minHours: 24, maxHours: 38, evidenceType: 'artifact_reference', evidenceDesc: 'Submit live deployment URL and GitHub repo for your capstone app.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Frontend Architecture & State Defense', description: 'Explain component boundaries, performance optimizations, and accessibility decisions.', skillId: 'react', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured project ownership defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse frontend system design, live debugging, and portfolio storytelling.',
        outcome: 'Step into frontend interviews ready to demo and defend live work.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Frontend Architecture & Debugging Mock', description: 'Practice React state debugging, performance trade-offs, and UI system design.', skillId: 'react', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock frontend technical interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Frontend Portfolio & Hiring Readiness', description: 'Finalize live interactive demos, accessible portfolio links, and targeted resume metrics.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified frontend portfolio and application materials.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 3. DATA SCIENCE — Data Scientist
  // =========================================================================
  buildTrack({
    prefix: 'DS',
    roleId: 'data-scientist',
    title: 'Data Scientist',
    aliases: ['Applied Data Scientist', 'Product Data Scientist', 'Quantitative Analyst'],
    industryId: 'data-science',
    summary: 'Combine Python, SQL, statistical inference, experimentation, and predictive modeling to turn messy data into reliable decisions.',
    entryProfile: 'Analytical thinkers building fluency across statistical reasoning, Python data pipelines, A/B experimentation, and machine learning.',
    targetOutcomes: [
      'Extract and clean large datasets using analytical SQL and Python (pandas/NumPy)',
      'Design statistically sound A/B experiments and communicate causal insights clearly',
      'Train, validate, and interpret supervised models without data leakage',
    ],
    roleOverview: {
      headline: 'What does the Data Scientist path cover?',
      summary: 'From SQL and exploratory data analysis to hypothesis testing, causal inference, and predictive modeling.',
      suitsIf: [
        'You enjoy statistical rigor, experimentation, and framing ambiguous business questions',
        'You want to combine coding in Python/SQL with predictive modeling and decision science',
      ],
      considerations: [
        'Strong communication and experimental rigor matter just as much as model accuracy',
      ],
      scopeNote: 'Global v1 track covering Python, SQL, Statistics, Experimentation, and scikit-learn.',
    },
    primaryRef: ['scikit-learn User Guide', 'scikit-learn Developers', 'https://scikit-learn.org/stable/user_guide.html'],
    secondaryRef: ['pandas Official User Guide', 'PyData', 'https://pandas.pydata.org/docs/user_guide/index.html'],
    skills: [
      ['python', 'Python for Data Science', 'programming', ['Python 3', 'NumPy'], 'core', 1, 'Write clean, reproducible Python notebooks and modular data scripts'],
      ['sql', 'Analytical SQL', 'database', ['Window Functions', 'CTEs', 'PostgreSQL'], 'core', 1, 'Author CTEs, cohort aggregations, and window functions over event tables'],
      ['statistics-probability', 'Statistics & Probability', 'math', ['Statistical Inference', 'Distributions'], 'core', 1, 'Apply confidence intervals, p-values, power analysis, and Bayesian intuition'],
      ['pandas-data-wrangling', 'Data Wrangling (pandas)', 'data', ['pandas', 'Data Cleaning', 'EDA'], 'core', 1, 'Handle missing data, schema anomalies, joins, and exploratory diagnostics'],
      ['experimentation-ab-testing', 'A/B Testing & Experimentation', 'analytics', ['Hypothesis Testing', 'Causal Inference'], 'core', 2, 'Design randomized experiments, detect SRM, and guard against peeking'],
      ['machine-learning', 'Supervised Machine Learning', 'ml', ['scikit-learn', 'Classification', 'Regression'], 'core', 2, 'Train regularized baselines, tree ensembles, and cross-validated pipelines'],
      ['feature-engineering', 'Feature Engineering & Leakage Prevention', 'ml', ['Preprocessing', 'Cross-Validation'], 'core', 2, 'Build leakage-free scikit-learn Pipelines with temporal/group splits'],
      ['model-evaluation', 'Model Evaluation & Calibration', 'ml', ['ROC-AUC', 'PR-AUC', 'Precision-Recall'], 'core', 2, 'Select business-aligned metrics for imbalanced datasets and cost matrices'],
      ['data-visualization', 'Data Visualization & Storytelling', 'analytics', ['Matplotlib', 'Seaborn', 'Executive Readouts'], 'important', 2, 'Present clear uncertainty bars, cohort charts, and decision memos'],
      ['unsupervised-learning', 'Clustering & Dimensionality Reduction', 'ml', ['PCA', 'K-Means', 'Segmentation'], 'important', 3, 'Discover user segments and validate cluster stability'],
      ['time-series-forecasting', 'Time-Series Forecasting', 'ml', ['Forecasting', 'Seasonality'], 'important', 3, 'Evaluate rolling-origin forecasts with seasonal baselines'],
      ['reproducible-analytics', 'Reproducible Pipelines & Git', 'engineering', ['Git', 'Data Validation'], 'important', 3, 'Version notebooks, data contracts, and deterministic seeds'],
      ['metric-design', 'Product & Business Metric Framing', 'analytics', ['North Star Metrics', 'Guardrails'], 'important', 3, 'Translate product goals into measurable primary and guardrail metrics'],
      ['sql-optimization', 'Warehouse Query Performance', 'database', ['BigQuery', 'Partitioning'], 'optional', 4, 'Optimize analytical queries using partitioning and selective projections'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Python, SQL & Exploratory Foundations',
        description: 'Build fast, clean data manipulation habits across SQL and Python.',
        outcome: 'Query, clean, and audit real-world tabular datasets reproducibly.',
        nodes: [
          { code: 'PYTHON_CORE', nodeType: 'skill', title: 'Python & NumPy Vectorized Computing', description: 'Write clean modular Python functions and vectorized numerical transformations.', skillId: 'python', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share a clean Python data-cleaning script with reproducible outputs.' },
          { code: 'SQL_ANALYTICS', nodeType: 'skill', title: 'Analytical SQL: CTEs, Cohorts & Windows', description: 'Compute retention cohorts, rolling metrics, and funnel drop-offs in SQL.', skillId: 'sql', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Submit SQL queries computing funnel conversion and rolling retention.' },
          { code: 'PANDAS_EDA', nodeType: 'technology', title: 'pandas Wrangling & Data Quality Audits', description: 'Profile distributions, outliers, duplicates, and missingness patterns.', skillId: 'pandas-data-wrangling', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Provide an exploratory data audit documenting anomalies and fixes.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Statistical Inference & Experimentation',
        description: 'Master statistical reasoning, A/B experiment design, and clear analytical storytelling.',
        outcome: 'Design and evaluate rigorous experiments that drive product decisions.',
        nodes: [
          { code: 'STATS_INFER', nodeType: 'skill', title: 'Probability, Distributions & Inference', description: 'Apply sampling distributions, confidence intervals, and hypothesis tests accurately.', skillId: 'statistics-probability', minHours: 12, maxHours: 20, evidenceType: 'self_report', evidenceDesc: 'Document statistical calculations and assumption checks.' },
          { code: 'AB_TESTING', nodeType: 'technology', title: 'A/B Experiment Design & Guardrail Metrics', description: 'Calculate MDE/sample size, check SRM, and prevent multiple-testing inflation.', skillId: 'experimentation-ab-testing', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Write an A/B experiment spec with primary and guardrail metrics.' },
          { code: 'VIZ_STORY', nodeType: 'skill', title: 'Visual Storytelling & Executive Readouts', description: 'Communicate insights and uncertainty clearly to non-technical stakeholders.', skillId: 'data-visualization', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Share an analytical readout with annotated visuals and clear recommendations.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Predictive Modeling & Applied Case Study',
        description: 'Build leakage-free machine learning pipelines and solve a real predictive problem.',
        outcome: 'Deliver a validated end-to-end modeling study.',
        nodes: [
          { code: 'ML_PIPELINE', nodeType: 'technology', title: 'scikit-learn Pipelines & Feature Engineering', description: 'Prevent train-test leakage with proper scalers, encoders, and temporal splits.', skillId: 'feature-engineering', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Show a leakage-free preprocessing and cross-validation pipeline.' },
          { code: 'MODEL_EVAL', nodeType: 'skill', title: 'Model Evaluation, Imbalance & Calibration', description: 'Compare baselines vs ensembles using PR-AUC, F1, calibration, and business cost.', skillId: 'model-evaluation', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document error analysis and threshold selection rationale.' },
          { code: 'PROJ_EXP_STUDY', nodeType: 'project', title: 'End-to-End Funnel & Experiment Analysis', description: 'Analyze an event dataset in SQL/Python and deliver an actionable experiment recommendation.', skillId: 'experimentation-ab-testing', minHours: 16, maxHours: 26, evidenceType: 'artifact_reference', evidenceDesc: 'Link a GitHub repository with reproducible notebooks and executive summary.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Advanced Modeling & Validation',
        description: 'Expand into segmentation/forecasting and validate core Data Science skills.',
        outcome: 'Confirm statistical, SQL, and ML fluency through objective checks.',
        nodes: [
          { code: 'ADV_MODELING', nodeType: 'skill', title: 'Time-Series Forecasting & Segmentation', description: 'Apply rolling-origin backtests and interpretable clustering techniques.', skillId: 'time-series-forecasting', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Compare naive seasonal baseline against a tuned forecasting model.' },
          { code: 'ASSESS_DS', nodeType: 'assessment', title: 'Data Science, SQL & Statistics Self-Check', description: 'Pass objective checks covering leakage, A/B testing, SQL windows, and evaluation metrics.', skillId: 'statistics-probability', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Data Science skill self-check.' },
          { code: 'REPRO_PIPE', nodeType: 'technology', title: 'Reproducible Code & Metric Governance', description: 'Refactor notebooks into tested Python modules with data schema assertions.', skillId: 'reproducible-analytics', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document modular pipeline structure and automated data checks.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Predictive Capstone & Methodology Defense',
        description: 'Ship a complete predictive modeling capstone and defend every methodological trade-off.',
        outcome: 'Demonstrate verifiable end-to-end Data Science ownership.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Production-Quality Predictive Science Capstone', description: 'Build a reproducible churn, demand, or risk model with baseline comparisons and business ROI analysis.', skillId: 'machine-learning', minHours: 24, maxHours: 38, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub repository with data pipeline, validation metrics, and decision memo.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Modeling & Experiment Methodology Defense', description: 'Defend feature selection, leakage controls, metric choice, and failure slices.', skillId: 'machine-learning', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured project methodology defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Prepare for SQL/stats case interviews, ML trade-off rounds, and portfolio walkthroughs.',
        outcome: 'Enter Data Science hiring loops with defended portfolio evidence.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Data Science Case & Modeling Mock Interview', description: 'Practice metric diagnosis, experiment design, and model trade-offs with rubric feedback.', skillId: 'experimentation-ab-testing', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock Data Science technical interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Data Science Portfolio & Hiring Readiness', description: 'Package case studies, notebooks, and quantified impact statements for Data Scientist roles.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified portfolio links and role-ready resume.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 4. DATA SCIENCE — Data Analyst
  // =========================================================================
  buildTrack({
    prefix: 'DA',
    roleId: 'data-analyst',
    title: 'Data Analyst',
    aliases: ['Business Data Analyst', 'Product Analyst', 'BI Analyst'],
    industryId: 'data-science',
    summary: 'Transform operational and product data into trustworthy KPI dashboards, SQL models, and clear business recommendations.',
    entryProfile: 'Detail-oriented problem solvers learning SQL, spreadsheet modeling, BI dashboards, and stakeholder analytics.',
    targetOutcomes: [
      'Write accurate multi-table SQL queries for funnels, cohorts, and revenue reporting',
      'Build self-serve BI dashboards with clear metric definitions and data-quality checks',
      'Present concise root-cause analyses that unblock product and business decisions',
    ],
    roleOverview: {
      headline: 'What does the Data Analyst path cover?',
      summary: 'Master SQL, spreadsheet modeling, BI visualization, KPI design, and Python automation for decision analytics.',
      suitsIf: [
        'You enjoy investigating business trends, building clear dashboards, and answering stakeholder questions',
        'You prefer high-impact SQL and visual storytelling over deep neural network research',
      ],
      considerations: [
        'Accuracy, metric governance, and clear executive communication are essential daily habits',
      ],
      scopeNote: 'Global v1 track covering SQL, BI Dashboards, Spreadsheet Modeling, and Python Analytics.',
    },
    primaryRef: ['PostgreSQL Tutorial & Analytical Queries', 'PostgreSQL Global Development Group', 'https://www.postgresql.org/docs/current/tutorial-window.html'],
    secondaryRef: ['Storytelling with Data Principles', 'NIST Engineering Statistics Handbook', 'https://www.itl.nist.gov/div898/handbook/'],
    skills: [
      ['sql', 'SQL Querying & Reporting', 'database', ['PostgreSQL', 'Joins', 'CTEs'], 'core', 1, 'Write multi-table joins, CTEs, and window aggregations accurately'],
      ['spreadsheets-modeling', 'Spreadsheet & Financial Modeling', 'analytics', ['Excel', 'Google Sheets', 'Pivot Tables'], 'core', 1, 'Build auditable lookup models, sensitivity tables, and cohort trackers'],
      ['bi-dashboards', 'BI Dashboard Design', 'analytics', ['Power BI', 'Tableau', 'Looker'], 'core', 1, 'Design interactive executive dashboards with clean drill-downs'],
      ['data-cleaning', 'Data Cleaning & Validation', 'data', ['Data Quality', 'Deduplication'], 'core', 1, 'Detect null spikes, join fan-outs, and schema mismatches before reporting'],
      ['kpi-metric-design', 'KPI & Funnel Metric Design', 'analytics', ['Conversion Funnels', 'Retention Cohorts'], 'core', 2, 'Define unambiguous formulas for CAC, LTV, retention, and activation'],
      ['data-visualization', 'Visual Encoding & Chart Selection', 'analytics', ['Charts', 'Storytelling'], 'core', 2, 'Select honest axes, clear hierarchy, and annotations for stakeholder clarity'],
      ['descriptive-statistics', 'Descriptive Statistics & Variance', 'math', ['Mean vs Median', 'Percentiles'], 'core', 2, 'Avoid Simpson’s paradox and skewed-average traps in business readouts'],
      ['python-analytics', 'Python Automation (pandas)', 'programming', ['Python', 'pandas'], 'important', 2, 'Automate recurring CSV/API extracts and anomaly checks in Python'],
      ['root-cause-analysis', 'Root-Cause Metric Diagnosis', 'analytics', ['Metric Tree', 'Decomposition'], 'core', 2, 'Decompose sudden KPI drops across segment, channel, and tracking layers'],
      ['data-modeling-bi', 'Star Schema & Semantic Layers', 'database', ['Fact & Dimension Tables', 'dbt'], 'important', 3, 'Structure clean fact/dimension tables to prevent double counting'],
      ['stakeholder-communication', 'Stakeholder Briefs & Scoping', 'communication', ['Decision Memos', 'Executive Summaries'], 'important', 2, 'Turn vague questions into scoped analytical plans with clear takeaways'],
      ['ab-test-readouts', 'Basic Experiment Readouts', 'analytics', ['Conversion Uplift', 'Significance'], 'important', 3, 'Interpret experiment dashboards and flag underpowered tests'],
      ['git', 'Version Control for SQL', 'workflow', ['Git', 'GitHub'], 'optional', 4, 'Track reusable SQL models and documentation in Git'],
      ['etl-fundamentals', 'ETL & Data Pipeline Basics', 'data', ['Scheduled Syncs', 'Data Freshness'], 'optional', 4, 'Monitor pipeline freshness and reconcile upstream source counts'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Analytical SQL & Spreadsheet Rigor',
        description: 'Master structured querying, spreadsheet modeling, and data-hygiene checks.',
        outcome: 'Produce accurate, auditable business summaries from raw tables.',
        nodes: [
          { code: 'SQL_CORE', nodeType: 'skill', title: 'SQL Joins, Aggregations & Grain Hygiene', description: 'Avoid join fan-outs, aggregate at the right grain, and validate row counts.', skillId: 'sql', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Share SQL queries reconciling raw event counts against summary tables.' },
          { code: 'SPREADSHEET_MOD', nodeType: 'skill', title: 'Auditable Spreadsheet & Cohort Models', description: 'Build dynamic cohort and variance models with clean assumption blocks.', skillId: 'spreadsheets-modeling', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Provide a structured cohort or revenue model with formula documentation.' },
          { code: 'DATA_CLEANING', nodeType: 'technology', title: 'Data Cleaning & Anomaly Detection Checks', description: 'Catch duplicates, timezone drift, and missing keys before charting.', skillId: 'data-cleaning', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document a pre-reporting data quality checklist.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · KPI Framing, Statistics & BI Craft',
        description: 'Design meaningful metrics and clear visual dashboards stakeholders trust.',
        outcome: 'Translate business goals into KPI trees and executive dashboards.',
        nodes: [
          { code: 'KPI_TREES', nodeType: 'skill', title: 'KPI Trees, Funnels & Retention Cohorts', description: 'Break top-line metrics into actionable driver trees and retention curves.', skillId: 'kpi-metric-design', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Map a complete KPI driver tree for a SaaS or e-commerce funnel.' },
          { code: 'BI_DASH', nodeType: 'technology', title: 'Interactive BI Dashboard Architecture', description: 'Build star-schema backed dashboards with filters, drill-downs, and tooltips.', skillId: 'bi-dashboards', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Share dashboard layout specs and metric glossary.' },
          { code: 'DESC_STATS', nodeType: 'skill', title: 'Distributions, Percentiles & Bias Traps', description: 'Use medians/p95s appropriately and spot Simpson’s paradox in segmented data.', skillId: 'descriptive-statistics', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Write a short analysis showing why segmented trends can reverse aggregates.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Python Automation & Applied BI Project',
        description: 'Automate repetitive cleaning with Python and deliver a complete BI dashboard.',
        outcome: 'Ship a live analytical dashboard backed by verified SQL logic.',
        nodes: [
          { code: 'PYTHON_PANDAS', nodeType: 'technology', title: 'Python & pandas for Repeatable Reporting', description: 'Automate multi-file merges, anomaly alerts, and clean exports.', skillId: 'python-analytics', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share a Python script automating a recurring weekly report.' },
          { code: 'ROOT_CAUSE', nodeType: 'skill', title: 'Root-Cause Metric Investigation', description: 'Diagnose sudden conversion drops systematically across instrumentation and segments.', skillId: 'root-cause-analysis', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Walk through a structured metric-drop diagnostic tree.' },
          { code: 'PROJ_BI_SUITE', nodeType: 'project', title: 'Executive KPI Dashboard & SQL Layer', description: 'Build a multi-view dashboard with documented SQL definitions and data-freshness checks.', skillId: 'bi-dashboards', minHours: 16, maxHours: 24, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub SQL models and dashboard screenshots/link.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Semantic Modeling & Skill Validation',
        description: 'Strengthen star-schema design, stakeholder memos, and objective analytics mastery.',
        outcome: 'Prove analytical accuracy through self-checks and semantic data modeling.',
        nodes: [
          { code: 'STAR_SCHEMA', nodeType: 'skill', title: 'Star Schema & Metric Governance', description: 'Separate fact and dimension tables so self-serve filters never double count.', skillId: 'data-modeling-bi', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Diagram fact/dimension tables for an analytics mart.' },
          { code: 'ASSESS_DA', nodeType: 'assessment', title: 'SQL, BI & Analytics Self-Check', description: 'Pass objective checks on SQL grain, KPI traps, visualization, and pandas.', skillId: 'sql', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Data Analyst skill self-check.' },
          { code: 'STAKEHOLDER_MEMO', nodeType: 'technology', title: 'Executive Decision Memos & Readouts', description: 'Structure bottom-line-up-front readouts with quantified next actions.', skillId: 'stakeholder-communication', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Publish a 1-page executive analytics memo.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · End-to-End Business Case Capstone',
        description: 'Deliver a full analytical investigation from raw tables to executive recommendation.',
        outcome: 'Build a standout portfolio case study demonstrating real business judgment.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'End-to-End Business Analytics Capstone', description: 'Combine SQL modeling, Python checks, BI visuals, and a decision memo solving a real business question.', skillId: 'kpi-metric-design', minHours: 20, maxHours: 32, evidenceType: 'artifact_reference', evidenceDesc: 'Link GitHub repo with SQL, dashboard visuals, and executive brief.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Analytics Methodology & Metric Defense', description: 'Defend data-cleaning assumptions, SQL grain, and recommended actions.', skillId: 'root-cause-analysis', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete structured analytics case defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse live SQL, metric-drop diagnostics, and stakeholder communication.',
        outcome: 'Enter Data Analyst interviews confident in both SQL and business framing.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'SQL & Business Case Mock Interview', description: 'Practice KPI decomposition, SQL trade-offs, and dashboard critique.', skillId: 'root-cause-analysis', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Complete a mock Data Analyst interview session.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Analyst Portfolio & Hiring Readiness', description: 'Polish portfolio case studies, SQL repositories, and quantified resume outcomes.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified analytics portfolio and hiring profile.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 5. ARTIFICIAL INTELLIGENCE — AI / ML Engineer
  // =========================================================================
  buildTrack({
    prefix: 'AI',
    roleId: 'ai-ml-engineer',
    title: 'AI / ML Engineer',
    aliases: ['Machine Learning Engineer', 'Applied AI Engineer', 'LLM Engineer'],
    industryId: 'artificial-intelligence',
    summary: 'Design, train, evaluate, and deploy production machine learning and LLM systems with rigorous evaluation harnesses and MLOps.',
    entryProfile: 'Software or data practitioners progressing into deep learning, retrieval-augmented LLM systems, evaluation, and model serving.',
    targetOutcomes: [
      'Build and debug PyTorch training loops and classical ML pipelines cleanly',
      'Architect grounded RAG and structured tool-calling LLM workflows with safety guardrails',
      'Deploy versioned models with automated offline/online evaluation and latency monitoring',
    ],
    roleOverview: {
      headline: 'What does the AI / ML Engineer path cover?',
      summary: 'From ML fundamentals and PyTorch deep learning to RAG pipelines, evaluation harnesses, and production MLOps.',
      suitsIf: [
        'You want to engineer intelligent production systems—not just run ad-hoc notebooks',
        'You enjoy combining software engineering discipline with model training and evaluation',
      ],
      considerations: [
        'Requires strong discipline in reproducible evaluation, cost/latency budgets, and safety guardrails',
      ],
      scopeNote: 'Global v1 track spanning Python/PyTorch, LLM/RAG Systems, Evaluation, and MLOps.',
    },
    primaryRef: ['PyTorch Official Tutorials', 'PyTorch Foundation', 'https://pytorch.org/tutorials/'],
    secondaryRef: ['Google Machine Learning Crash Course', 'Google Developers', 'https://developers.google.com/machine-learning/crash-course'],
    skills: [
      ['python', 'Production Python for ML', 'programming', ['Python', 'NumPy', 'Typing'], 'core', 1, 'Build tested, modular Python pipelines for data and inference'],
      ['ml-foundations', 'Classical ML & Optimization', 'ml', ['Gradient Descent', 'Regularization', 'Bias-Variance'], 'core', 1, 'Diagnose underfitting, overfitting, regularization, and feature drift'],
      ['deep-learning-pytorch', 'Deep Learning & PyTorch', 'ai', ['PyTorch', 'Neural Networks', 'Backprop'], 'core', 1, 'Implement custom Dataset/DataLoader, training loops, and checkpointing'],
      ['transformers-llms', 'Transformers & LLM Architecture', 'ai', ['Attention', 'Tokenization', 'Context Windows'], 'core', 2, 'Understand tokenization, embeddings, attention trade-offs, and inference params'],
      ['rag-retrieval', 'RAG & Vector Search Systems', 'ai', ['Embeddings', 'Chunking', 'Hybrid Search'], 'core', 2, 'Build hybrid retrieval pipelines with reranking and citation grounding'],
      ['llm-evaluation', 'AI Evaluation & Benchmarking', 'ai', ['Evals', 'Golden Datasets', 'Hallucination Checks'], 'core', 2, 'Measure precision, faithfulness, latency, and regressions before shipping'],
      ['prompt-tool-engineering', 'Structured Outputs & Tool Calling', 'ai', ['Schema Validation', 'Function Calling'], 'core', 2, 'Enforce strict JSON schemas, fallbacks, and injection-resistant prompts'],
      ['mlops-serving', 'Model Serving & MLOps', 'operations', ['FastAPI', 'Model Registry', 'Drift Monitoring'], 'core', 2, 'Serve models behind low-latency APIs with version tracking and drift alerts'],
      ['docker', 'Containerized ML Environments', 'devops', ['Docker', 'Reproducible Builds'], 'important', 3, 'Pin CUDA/Python dependencies in reproducible container images'],
      ['data-pipelines-ml', 'Training Data Pipelines & Versioning', 'data', ['Dataset Splits', 'Data Quality'], 'important', 2, 'Prevent leakage and track dataset versions across experiments'],
      ['ai-safety-guardrails', 'AI Safety, Privacy & Guardrails', 'security', ['Prompt Injection', 'PII Redaction'], 'core', 2, 'Defend against prompt injection, data exfiltration, and unsafe outputs'],
      ['inference-optimization', 'Latency, Caching & Cost Optimization', 'systems', ['Batching', 'Quantization', 'Semantic Cache'], 'important', 3, 'Reduce p95 latency and token/GPU cost without degrading quality'],
      ['fine-tuning', 'Parameter-Efficient Fine-Tuning', 'ai', ['LoRA', 'PEFT'], 'optional', 4, 'Know when fine-tuning beats prompting/RAG and how to evaluate gains'],
      ['distributed-training', 'GPU Memory & Scaling Basics', 'systems', ['Mixed Precision', 'Checkpointing'], 'optional', 4, 'Use mixed precision and gradient accumulation to manage VRAM budgets'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · ML Mathematics, Python & Data Discipline',
        description: 'Establish rock-solid foundations in Python engineering, optimization, and clean dataset splits.',
        outcome: 'Build leakage-free classical ML baselines with reproducible metrics.',
        nodes: [
          { code: 'ML_FOUNDATIONS', nodeType: 'skill', title: 'Loss Functions, Regularization & Generalization', description: 'Diagnose bias-variance trade-offs, learning rates, and metric alignment.', skillId: 'ml-foundations', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Compare regularized baselines and error curves on a real dataset.' },
          { code: 'DATA_SPLITS', nodeType: 'skill', title: 'Leakage-Free Dataset & Feature Pipelines', description: 'Version datasets, enforce schema contracts, and isolate train/val/test boundaries.', skillId: 'data-pipelines-ml', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document dataset versioning and leakage-prevention checks.' },
          { code: 'PYTORCH_CORE', nodeType: 'technology', title: 'PyTorch Tensors, Autograd & Training Loops', description: 'Build custom PyTorch modules, DataLoaders, and deterministic training runs.', skillId: 'deep-learning-pytorch', minHours: 14, maxHours: 22, evidenceType: 'self_report', evidenceDesc: 'Share a clean PyTorch training and validation script.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Transformers, Embeddings & RAG Engineering',
        description: 'Master modern LLM internals, retrieval pipelines, and structured tool execution.',
        outcome: 'Build grounded retrieval workflows with strict schema contracts.',
        nodes: [
          { code: 'TRANSFORMER_ARCH', nodeType: 'skill', title: 'Transformers, Tokenization & Embeddings', description: 'Understand attention cost, embedding similarity, and context-window limits.', skillId: 'transformers-llms', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Benchmark embedding retrieval accuracy across chunk sizes.' },
          { code: 'RAG_HYBRID', nodeType: 'technology', title: 'Hybrid RAG, Chunking & Citation Grounding', description: 'Combine lexical + vector retrieval with reranking and verifiable citations.', skillId: 'rag-retrieval', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Document retrieval architecture and citation grounding logic.' },
          { code: 'STRUCTURED_TOOLS', nodeType: 'skill', title: 'Structured JSON Outputs & Safe Tool Calling', description: 'Enforce schema-validated outputs, deterministic fallbacks, and timeout bounds.', skillId: 'prompt-tool-engineering', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Show schema-validated LLM tool execution with graceful fallback.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Evaluation Harnesses, Safety & Applied AI Build',
        description: 'Measure AI quality objectively and ship a guarded, evaluated AI service.',
        outcome: 'Deploy a grounded AI workflow backed by an automated eval suite.',
        nodes: [
          { code: 'EVAL_HARNESS', nodeType: 'technology', title: 'Golden Datasets & Automated Eval Harnesses', description: 'Build repeatable offline evals measuring recall, faithfulness, and latency.', skillId: 'llm-evaluation', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share an evaluation harness output comparing two pipeline variants.' },
          { code: 'AI_GUARDRAILS', nodeType: 'skill', title: 'Prompt Injection Defense & PII Redaction', description: 'Enforce input/output guardrails, refusal boundaries, and privacy scrubbing.', skillId: 'ai-safety-guardrails', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document adversarial test cases and redaction safeguards.' },
          { code: 'PROJ_RAG_APP', nodeType: 'project', title: 'Build an Evaluated Grounded RAG Service', description: 'Ship a citation-backed Q&A or extraction API with automated faithfulness evaluation.', skillId: 'rag-retrieval', minHours: 18, maxHours: 30, evidenceType: 'artifact_reference', evidenceDesc: 'Link GitHub repo containing the RAG service and golden eval report.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · MLOps Serving, Cost Control & Validation',
        description: 'Containerize and monitor inference workloads while verifying AI/ML fundamentals.',
        outcome: 'Operate predictable, cost-bounded AI services in production.',
        nodes: [
          { code: 'MLOPS_SERVING', nodeType: 'skill', title: 'Model Serving, Drift & Fallback Architecture', description: 'Track latency, token/compute cost, output drift, and deterministic fallbacks.', skillId: 'mlops-serving', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document serving API telemetry, drift alerts, and fallback triggers.' },
          { code: 'ASSESS_AI', nodeType: 'assessment', title: 'AI, ML & LLM Systems Self-Check', description: 'Pass objective checks on overfitting, PyTorch, RAG retrieval, evals, and AI safety.', skillId: 'machine-learning', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the AI/ML Engineering skill self-check.' },
          { code: 'INFERENCE_OPT', nodeType: 'technology', title: 'Inference Latency, Caching & Containerization', description: 'Package models in Docker and optimize throughput with batching and caching.', skillId: 'inference-optimization', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Report p95 latency and cost reduction before/after caching or batching.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Production AI Capstone & System Defense',
        description: 'Deliver an end-to-end evaluated AI/ML system and defend every trade-off.',
        outcome: 'Earn verifiable portfolio evidence of production AI engineering.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Production AI / ML System Capstone', description: 'Build and deploy an ML or LLM system with offline evals, safety guardrails, and serving telemetry.', skillId: 'mlops-serving', minHours: 25, maxHours: 40, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub repo, eval scorecard, and deployment documentation.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'AI System Architecture & Eval Defense', description: 'Defend retrieval/model choices, hallucination controls, and latency/cost trade-offs.', skillId: 'llm-evaluation', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured AI architecture ownership defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse ML system design, debugging failure modes, and capstone walkthroughs.',
        outcome: 'Enter AI/ML Engineer interviews ready to defend real production systems.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'AI / ML System Design Mock Interview', description: 'Practice model selection, eval design, and production ML debugging under rubric feedback.', skillId: 'mlops-serving', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock AI/ML technical interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'AI Engineer Portfolio & Hiring Readiness', description: 'Present verified AI repositories, eval benchmarks, and clear architectural write-ups.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified AI portfolio and application readiness.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 6. CYBERSECURITY — Cybersecurity Analyst
  // =========================================================================
  buildTrack({
    prefix: 'CY',
    roleId: 'cybersecurity-analyst',
    title: 'Cybersecurity Analyst',
    aliases: ['SOC Analyst', 'Information Security Analyst', 'Security Operations Analyst'],
    industryId: 'cybersecurity',
    summary: 'Defend applications, networks, and cloud identities through threat modeling, SIEM alert triage, vulnerability management, and incident response.',
    entryProfile: 'Aspiring defenders building practical fluency in networking, Linux, OWASP security, log analysis, and structured incident containment.',
    targetOutcomes: [
      'Analyze TCP/IP traffic, authentication logs, and SIEM alerts to separate true threats from noise',
      'Identify and remediate OWASP Top 10 web vulnerabilities and IAM misconfigurations',
      'Execute structured incident response playbooks from triage through postmortem hardening',
    ],
    roleOverview: {
      headline: 'What does the Cybersecurity Analyst path cover?',
      summary: 'Master networking, Linux security, OWASP web defense, SIEM triage, threat modeling, and incident response.',
      suitsIf: [
        'You enjoy investigative log analysis, thinking adversarially, and hardening real systems',
        'You thrive under structured incident playbooks and defensive risk prioritization',
      ],
      considerations: [
        'Requires ethical discipline, clear written incident reports, and continuous threat awareness',
      ],
      scopeNote: 'Global v1 track aligned with NIST NICE Cyber Defense & OWASP defensive standards.',
    },
    primaryRef: ['NIST Cybersecurity Framework 2.0', 'NIST', 'https://www.nist.gov/cyberframework'],
    secondaryRef: ['OWASP Application Security Verification Standard', 'OWASP Foundation', 'https://owasp.org/www-project-application-security-verification-standard/'],
    skills: [
      ['network-security', 'Networking & TCP/IP Security', 'security', ['TCP/IP', 'DNS', 'TLS', 'Firewalls'], 'core', 1, 'Inspect packet flows, TLS handshakes, DNS anomalies, and firewall rules'],
      ['linux-hardening', 'Linux Administration & Hardening', 'systems', ['Linux', 'Permissions', 'SSH', 'Auditd'], 'core', 1, 'Audit Linux users, file permissions, running processes, and system logs'],
      ['owasp-appsec', 'OWASP Top 10 & Web AppSec', 'security', ['OWASP', 'XSS', 'SQLi', 'SSRF', 'IDOR'], 'core', 1, 'Identify, explain, and remediate injection, broken access control, and SSRF'],
      ['siem-log-triage', 'SIEM & Log Analysis', 'security', ['SIEM', 'Detection Rules', 'Log Correlation'], 'core', 1, 'Correlate auth, proxy, and endpoint logs to detect suspicious patterns'],
      ['threat-modeling', 'Threat Modeling (STRIDE)', 'security', ['STRIDE', 'Attack Surface', 'Risk Matrix'], 'core', 2, 'Map trust boundaries, attacker paths, and prioritized mitigations'],
      ['incident-response', 'Incident Response & Containment', 'security', ['NIST IR', 'Triage', 'Postmortems'], 'core', 2, 'Execute preparation, detection, containment, eradication, and recovery steps'],
      ['iam-identity-security', 'Identity, IAM & Least Privilege', 'security', ['IAM', 'MFA', 'Zero Trust', 'RBAC'], 'core', 2, 'Audit overly permissive policies, stale keys, and privilege escalation paths'],
      ['vulnerability-management', 'Vulnerability Assessment & CVSS', 'security', ['CVE', 'CVSS', 'Remediation SLA'], 'core', 2, 'Prioritize vulnerabilities by exploitability and business asset criticality'],
      ['cryptography-basics', 'Applied Cryptography & PKI', 'security', ['TLS', 'Hashing', 'Key Rotation'], 'important', 2, 'Select proper password hashing, TLS configs, and secret-rotation practices'],
      ['security-scripting', 'Security Automation (Python/Bash)', 'programming', ['Bash', 'Python', 'Log Parsing'], 'important', 3, 'Automate IOC enrichment, log parsing, and configuration compliance checks'],
      ['cloud-security-posture', 'Cloud Security Fundamentals', 'cloud', ['CSPM', 'S3/Storage Hardening'], 'important', 3, 'Detect public storage exposures, open security groups, and secret leaks'],
      ['mitre-attack', 'MITRE ATT&CK Mapping', 'security', ['ATT&CK', 'TTPs'], 'important', 3, 'Map observed alerts to adversary tactics and detection gaps'],
      ['compliance-privacy', 'Security Governance & DPDP/GDPR', 'governance', ['DPDP', 'Audit Trails'], 'optional', 4, 'Align audit logging, encryption, and data retention with privacy laws'],
      ['packet-capture', 'Packet Analysis Basics', 'security', ['Wireshark', 'PCAP'], 'optional', 4, 'Inspect PCAP captures to trace lateral movement or exfiltration'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Networking, Linux & Security Foundations',
        description: 'Build fluency in how networks, operating systems, and cryptographic controls behave.',
        outcome: 'Audit network traffic and Linux host posture confidently.',
        nodes: [
          { code: 'NET_TCPIP', nodeType: 'skill', title: 'TCP/IP, DNS, TLS & Network Defense', description: 'Understand packet flows, ports, TLS certificates, and firewall segmentation.', skillId: 'network-security', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Analyze sample firewall rules and TLS/DNS failure scenarios.' },
          { code: 'LINUX_SEC', nodeType: 'skill', title: 'Linux Permissions, Processes & Audit Logs', description: 'Inspect `/var/log`, SSH hardening, sudoers boundaries, and active sockets.', skillId: 'linux-hardening', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document a Linux host hardening checklist and log audit.' },
          { code: 'CRYPTO_PKI', nodeType: 'technology', title: 'Applied Cryptography, Hashing & Secrets', description: 'Distinguish encryption vs hashing, password KDFs, and safe key rotation.', skillId: 'cryptography-basics', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Explain proper secret storage, TLS configuration, and rotation workflows.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Application Security & Threat Modeling',
        description: 'Learn how modern web and identity attacks work and how to stop them by design.',
        outcome: 'Model system threats and remediate OWASP and IAM flaws.',
        nodes: [
          { code: 'OWASP_DEF', nodeType: 'skill', title: 'OWASP Top 10: IDOR, XSS, Injection & SSRF', description: 'Trace vulnerability root causes and verify code-level remediations.', skillId: 'owasp-appsec', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Write remediation notes for at least five OWASP vulnerability classes.' },
          { code: 'THREAT_STRIDE', nodeType: 'technology', title: 'STRIDE Threat Modeling & Trust Boundaries', description: 'Diagram system data flows and rank threats by likelihood and blast radius.', skillId: 'threat-modeling', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Produce a STRIDE threat model for a web API architecture.' },
          { code: 'IAM_LEAST_PRIV', nodeType: 'skill', title: 'IAM Least Privilege & Zero-Trust Boundaries', description: 'Eliminate wildcard roles, enforce MFA, and isolate service credentials.', skillId: 'iam-identity-security', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Audit and tighten an overly permissive IAM policy example.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · SIEM Triage, Detection & Applied Lab',
        description: 'Practice alert investigation, ATT&CK mapping, and automated log triage.',
        outcome: 'Investigate simulated incidents with repeatable detection logic.',
        nodes: [
          { code: 'SIEM_TRIAGE', nodeType: 'technology', title: 'SIEM Correlation & Alert Investigation', description: 'Correlate authentication spikes, anomalous IPs, and privilege changes.', skillId: 'siem-log-triage', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Write structured SIEM queries detecting brute-force and lateral activity.' },
          { code: 'VULN_MGMT', nodeType: 'skill', title: 'Vulnerability Prioritization & Remediation', description: 'Combine CVSS, exploitability, and asset exposure to prioritize patches.', skillId: 'vulnerability-management', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Build a risk-ranked remediation plan from a sample scan report.' },
          { code: 'PROJ_SEC_LAB', nodeType: 'project', title: 'Build a Log-Triage & Detection Playbook Repo', description: 'Create Python/Bash log parsers, detection rules, and MITRE ATT&CK mappings.', skillId: 'security-scripting', minHours: 16, maxHours: 26, evidenceType: 'artifact_reference', evidenceDesc: 'Link GitHub repository with detection scripts and sample triage reports.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Incident Response & Defensive Validation',
        description: 'Master structured incident containment and verify defensive security expertise.',
        outcome: 'Execute disciplined incident playbooks and pass objective checks.',
        nodes: [
          { code: 'INCIDENT_RESP', nodeType: 'skill', title: 'NIST Incident Response & Blameless Postmortems', description: 'Follow containment, evidence preservation, eradication, and lessons learned.', skillId: 'incident-response', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Draft a complete incident timeline and containment playbook.' },
          { code: 'ASSESS_CYBER', nodeType: 'assessment', title: 'Cybersecurity Operations & AppSec Self-Check', description: 'Pass objective checks on OWASP, SIEM triage, IAM, networking, and incident response.', skillId: 'owasp-appsec', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Cybersecurity Analyst skill self-check.' },
          { code: 'CLOUD_POSTURE', nodeType: 'technology', title: 'Cloud Security Posture & Secret Scanning', description: 'Audit storage buckets, network ingress rules, and CI secret hygiene.', skillId: 'cloud-security-posture', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document cloud posture audit checks and remediation steps.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Security Audit Capstone & Defense',
        description: 'Deliver a comprehensive defensive security audit and incident-response portfolio.',
        outcome: 'Prove real-world analytical rigor and risk-prioritization judgment.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Full-Scope App & Cloud Security Audit Capstone', description: 'Produce a threat model, vulnerability report, detection rules, and incident playbook for a multi-tier app.', skillId: 'threat-modeling', minHours: 22, maxHours: 36, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub portfolio containing threat model, scripts, and audit report.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Threat Model & Containment Defense', description: 'Defend threat prioritization, detection logic, and containment trade-offs.', skillId: 'incident-response', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured security capstone defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Practice live SOC triage scenarios, AppSec reviews, and hiring narratives.',
        outcome: 'Enter Cybersecurity Analyst interviews ready to walk through real investigations.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'SOC Triage & Security Defense Mock Interview', description: 'Rehearse incident containment, OWASP fixes, and threat modeling with rubric feedback.', skillId: 'incident-response', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock Cybersecurity Analyst interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Cybersecurity Portfolio & Hiring Readiness', description: 'Align documented playbooks, scripts, and resume impact for analyst roles.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified defensive portfolio and application readiness.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 7. CLOUD ENGINEERING — Cloud Engineer
  // =========================================================================
  buildTrack({
    prefix: 'CL',
    roleId: 'cloud-engineer',
    title: 'Cloud Engineer',
    aliases: ['Cloud Infrastructure Engineer', 'AWS Cloud Engineer', 'Platform Cloud Engineer'],
    industryId: 'cloud-engineering',
    summary: 'Architect resilient, secure, cost-efficient cloud infrastructure using VPC networking, IAM governance, managed services, and Terraform IaC.',
    entryProfile: 'Engineers building hands-on command over cloud networking, identity boundaries, Terraform provisioning, and high-availability design.',
    targetOutcomes: [
      'Design segmented cloud networks (VPCs, subnets, routing, load balancers) with least-privilege IAM',
      'Provision repeatable multi-environment cloud stacks declaratively with Terraform',
      'Architect multi-AZ failover, automated backups, encryption, and FinOps cost controls',
    ],
    roleOverview: {
      headline: 'What does the Cloud Engineer path cover?',
      summary: 'From cloud networking and IAM security to Terraform Infrastructure as Code, high availability, and FinOps.',
      suitsIf: [
        'You enjoy designing scalable infrastructure blueprints and automating cloud environments',
        'You value reliability, security boundaries, and predictable cost governance',
      ],
      considerations: [
        'Every misconfiguration impacts security or billing—discipline with IaC and drift checks is vital',
      ],
      scopeNote: 'Global v1 track grounded in AWS/cloud-agnostic Well-Architected principles and Terraform.',
    },
    primaryRef: ['AWS Well-Architected Framework', 'Amazon Web Services', 'https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html'],
    secondaryRef: ['HashiCorp Terraform Documentation', 'HashiCorp', 'https://developer.hashicorp.com/terraform/docs'],
    skills: [
      ['cloud-networking', 'Cloud Networking & VPCs', 'cloud', ['VPC', 'Subnets', 'DNS', 'Load Balancing'], 'core', 1, 'Design public/private subnets, NAT gateways, routing tables, and TLS ingress'],
      ['cloud-iam', 'Cloud IAM & Identity Boundaries', 'security', ['IAM Policies', 'Roles', 'OIDC'], 'core', 1, 'Craft least-privilege IAM roles, short-lived OIDC tokens, and resource policies'],
      ['terraform-iac', 'Terraform & Infrastructure as Code', 'cloud', ['Terraform', 'IaC', 'State Locking'], 'core', 1, 'Author modular Terraform with remote encrypted state and drift detection'],
      ['cloud-compute', 'Cloud Compute & Autoscaling', 'cloud', ['EC2', 'Managed Containers', 'Autoscaling'], 'core', 1, 'Configure health-checked autoscaling groups and rolling deployments'],
      ['cloud-storage-db', 'Cloud Storage & Managed Databases', 'cloud', ['S3', 'RDS', 'Backups', 'Encryption'], 'core', 2, 'Enforce encryption at rest, lifecycle rules, and multi-AZ database backups'],
      ['serverless-events', 'Serverless & Event-Driven Cloud', 'cloud', ['Lambda', 'SQS', 'EventBridge'], 'important', 2, 'Design decoupled event workflows with dead-letter queues and concurrency caps'],
      ['high-availability-dr', 'High Availability & Disaster Recovery', 'architecture', ['Multi-AZ', 'RPO/RTO', 'Failover'], 'core', 2, 'Architect active-active/warm-standby recovery meeting clear RPO/RTO targets'],
      ['cloud-observability', 'Cloud Monitoring & Alerting', 'operations', ['CloudWatch', 'Logs', 'SLO Alarms'], 'core', 2, 'Instrument golden-signal dashboards and actionable alert thresholds'],
      ['cloud-security', 'Cloud Encryption, KMS & Secrets', 'security', ['KMS', 'Secrets Manager', 'WAF'], 'core', 2, 'Protect secrets outside code and enforce TLS and WAF edge filtering'],
      ['finops-cost', 'Cloud FinOps & Cost Optimization', 'operations', ['Cost Tagging', 'Right-Sizing', 'Budgets'], 'important', 3, 'Tag resources cleanly, set budget alerts, and eliminate idle spend'],
      ['linux-networking', 'Linux & Shell Foundations', 'systems', ['Linux', 'Bash', 'SSH'], 'core', 1, 'Troubleshoot cloud hosts, DNS resolution, and socket connectivity'],
      ['docker', 'Container Workloads on Cloud', 'devops', ['Docker', 'ECS/EKS', 'Container Registry'], 'important', 3, 'Publish signed container images to managed registries with vulnerability scans'],
      ['cdn-edge', 'CDN & Edge Caching', 'cloud', ['CloudFront', 'Edge Caching'], 'optional', 4, 'Configure cache headers and origin access controls cleanly'],
      ['multi-env-governance', 'Multi-Account Cloud Governance', 'cloud', ['Staging/Prod Isolation', 'Guardrails'], 'optional', 4, 'Separate dev, staging, and production blast radii cleanly'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Linux, Cloud Networking & IAM Core',
        description: 'Master cloud network isolation, identity boundaries, and host troubleshooting.',
        outcome: 'Design segmented cloud networks protected by least-privilege IAM.',
        nodes: [
          { code: 'VPC_NET', nodeType: 'skill', title: 'VPC Architecture, Subnets & Load Balancing', description: 'Segment public ingress from private application and database tiers cleanly.', skillId: 'cloud-networking', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Diagram a 3-tier VPC layout with route tables and security groups.' },
          { code: 'IAM_GOV', nodeType: 'skill', title: 'Least-Privilege IAM & OIDC Federation', description: 'Replace static long-lived keys with scoped roles and federated CI credentials.', skillId: 'cloud-iam', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Write scoped IAM policy JSON avoiding wildcard permissions.' },
          { code: 'LINUX_OPS', nodeType: 'technology', title: 'Linux Network Diagnostics & Automation', description: 'Diagnose DNS, TLS, routing, and service health from the command line.', skillId: 'linux-networking', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Share shell troubleshooting runbook for connectivity failures.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Compute, Storage & Infrastructure as Code',
        description: 'Codify cloud environments declaratively using modular Terraform and managed services.',
        outcome: 'Provision reproducible cloud compute and encrypted storage via IaC.',
        nodes: [
          { code: 'TERRAFORM_MOD', nodeType: 'technology', title: 'Modular Terraform & Remote State Locking', description: 'Structure reusable IaC modules with remote state locking and plan reviews.', skillId: 'terraform-iac', minHours: 14, maxHours: 22, evidenceType: 'self_report', evidenceDesc: 'Share modular Terraform code with remote backend configuration.' },
          { code: 'COMPUTE_SCALE', nodeType: 'skill', title: 'Autoscaling Compute & Managed Containers', description: 'Configure rolling updates, health checks, and target-tracking scaling policies.', skillId: 'cloud-compute', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document autoscaling rules and zero-downtime deployment settings.' },
          { code: 'STORAGE_DB', nodeType: 'skill', title: 'Managed Databases, Encryption & Backups', description: 'Configure automated snapshots, point-in-time recovery, and KMS encryption.', skillId: 'cloud-storage-db', minHours: 10, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Detail database backup retention, encryption, and private subnet rules.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Event-Driven Cloud & Applied IaC Project',
        description: 'Combine serverless queues, secrets management, and a reproducible Terraform stack.',
        outcome: 'Deliver a version-controlled, multi-tier cloud infrastructure repo.',
        nodes: [
          { code: 'SERVERLESS_Q', nodeType: 'technology', title: 'Serverless Functions & Decoupled Queues', description: 'Build resilient async pipelines with DLQs, idempotency, and concurrency limits.', skillId: 'serverless-events', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Explain queue retry and dead-letter handling architecture.' },
          { code: 'KMS_SECRETS', nodeType: 'skill', title: 'KMS Encryption, Secrets & Edge Security', description: 'Inject runtime secrets securely and enforce TLS + WAF boundaries.', skillId: 'cloud-security', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document secret rotation and edge-filtering architecture.' },
          { code: 'PROJ_IAC_STACK', nodeType: 'project', title: 'Provision a Multi-Tier Cloud Stack with Terraform', description: 'Codify VPC, IAM, autoscaled app tier, managed database, and alerts in Git-reviewed Terraform.', skillId: 'terraform-iac', minHours: 18, maxHours: 28, evidenceType: 'artifact_reference', evidenceDesc: 'Link GitHub repository with modular Terraform code and architecture diagram.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Resilience, FinOps & Cloud Validation',
        description: 'Harden disaster recovery, monitor SLOs, control cloud spend, and verify core skills.',
        outcome: 'Operate cost-aware, fault-tolerant cloud platforms.',
        nodes: [
          { code: 'HA_DR_PLAN', nodeType: 'skill', title: 'Multi-AZ Resilience & RPO/RTO Recovery', description: 'Design failover runbooks and verify backup restoration drills.', skillId: 'high-availability-dr', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Define RPO/RTO targets and failover verification steps.' },
          { code: 'ASSESS_CLOUD', nodeType: 'assessment', title: 'Cloud Networking, IAM & Terraform Self-Check', description: 'Pass objective checks on VPC isolation, IAM least privilege, Terraform state, and DR.', skillId: 'cloud-networking', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Cloud Engineering skill self-check.' },
          { code: 'FINOPS_OBS', nodeType: 'technology', title: 'Cloud Observability & FinOps Governance', description: 'Configure golden-signal alarms, cost allocation tags, and anomaly budgets.', skillId: 'finops-cost', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Share tagging policy, budget alerts, and SLO alarm configuration.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Well-Architected Capstone & Defense',
        description: 'Build an end-to-end production cloud blueprint and defend architectural decisions.',
        outcome: 'Demonstrate verifiable cloud infrastructure ownership.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Well-Architected Multi-Environment Cloud Capstone', description: 'Deliver staging/prod Terraform environments with CI plan checks, failover design, and cost model.', skillId: 'high-availability-dr', minHours: 24, maxHours: 38, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub IaC repo, cost estimate, and Well-Architected review notes.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Cloud Architecture & Failure-Mode Defense', description: 'Defend network boundaries, IAM blast radius, state management, and failover trade-offs.', skillId: 'terraform-iac', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured cloud architecture defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse cloud architecture whiteboards, outage triage, and portfolio walkthroughs.',
        outcome: 'Enter Cloud Engineer interviews backed by verified IaC portfolios.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Cloud Architecture & Outage Triage Mock', description: 'Practice VPC/IAM design, Terraform drift recovery, and multi-AZ resilience trade-offs.', skillId: 'cloud-networking', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock Cloud Engineer technical interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Cloud Portfolio & Hiring Readiness', description: 'Package verified Terraform repos, architecture diagrams, and quantified reliability impact.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified cloud portfolio and hiring materials.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 8. DEVOPS — DevOps Engineer
  // =========================================================================
  buildTrack({
    prefix: 'DO',
    roleId: 'devops-engineer',
    title: 'DevOps Engineer',
    aliases: ['Site Reliability Engineer', 'Platform Engineer', 'Release & Infrastructure Engineer'],
    industryId: 'devops',
    summary: 'Accelerate safe software delivery with automated CI/CD pipelines, Docker, Kubernetes orchestration, GitOps, and SLO-driven observability.',
    entryProfile: 'Engineers connecting software delivery pipelines, container orchestration, infrastructure automation, and production reliability.',
    targetOutcomes: [
      'Build automated CI/CD pipelines with security scans, build gates, and zero-downtime rollbacks',
      'Operate containerized workloads cleanly with Docker and Kubernetes manifests/Helm',
      'Implement Prometheus/OpenTelemetry observability, SLO error budgets, and incident runbooks',
    ],
    roleOverview: {
      headline: 'What does the DevOps Engineer path cover?',
      summary: 'From Linux automation and Docker containers to Kubernetes, CI/CD pipelines, GitOps, and SRE observability.',
      suitsIf: [
        'You love automating repetitive delivery friction and keeping production systems fast and resilient',
        'You enjoy working across developer tooling, containers, pipelines, and reliability metrics',
      ],
      considerations: [
        'Balances delivery velocity with strict release safety, rollback speed, and operational calm',
      ],
      scopeNote: 'Global v1 track aligned with DORA metrics, Docker, Kubernetes, CI/CD, and OpenTelemetry.',
    },
    primaryRef: ['Kubernetes Official Documentation', 'Cloud Native Computing Foundation', 'https://kubernetes.io/docs/concepts/'],
    secondaryRef: ['Google Site Reliability Engineering Book', 'Google', 'https://sre.google/sre-book/table-of-contents/'],
    skills: [
      ['linux-shell', 'Linux Internals & Shell Scripting', 'systems', ['Linux', 'Bash', 'Systemd'], 'core', 1, 'Automate diagnostics, process limits, and release scripts safely in Bash'],
      ['git-release-flow', 'Git Workflows & Release Engineering', 'workflow', ['Git', 'SemVer', 'Trunk-Based'], 'core', 1, 'Manage trunk-based releases, changelogs, and safe revert strategies'],
      ['docker', 'Docker & Multi-Stage Containers', 'devops', ['Dockerfile', 'BuildKit', 'Distroless'], 'core', 1, 'Build minimal, non-root, reproducible container images with healthchecks'],
      ['ci-cd-pipelines', 'CI/CD Pipeline Architecture', 'devops', ['GitHub Actions', 'Build Gates', 'Artifact Signing'], 'core', 1, 'Automate linting, hermetic tests, security scans, and staged deployments'],
      ['kubernetes', 'Kubernetes Core Orchestration', 'devops', ['K8s', 'Deployments', 'Services', 'Ingress'], 'core', 2, 'Configure Deployments, probes, resource limits, RBAC, and HPA cleanly'],
      ['observability-slo', 'Observability, Metrics & SLOs', 'operations', ['Prometheus', 'Grafana', 'OpenTelemetry', 'SLOs'], 'core', 2, 'Track Golden Signals, alert on SLO burn rates, and correlate distributed traces'],
      ['iac-automation', 'Infrastructure Automation (Terraform/Ansible)', 'cloud', ['Terraform', 'Configuration Mgmt'], 'core', 2, 'Provision reproducible environments and eliminate manual snowflaking'],
      ['deployment-strategies', 'Progressive Delivery & Rollbacks', 'devops', ['Blue-Green', 'Canary', 'Feature Flags'], 'core', 2, 'Execute canary/blue-green rollouts with automated rollback triggers'],
      ['devsecops', 'DevSecOps & Supply Chain Security', 'security', ['SBOM', 'Image Scanning', 'Secret Scanning'], 'important', 2, 'Gate releases on dependency CVEs, container scans, and secret checks'],
      ['incident-sre', 'Incident Response & Blameless Postmortems', 'operations', ['Runbooks', 'MTTR', 'Postmortems'], 'core', 2, 'Run structured incident triage and convert root causes into automated guardrails'],
      ['helm-gitops', 'Helm & GitOps Delivery', 'devops', ['Helm', 'Argo CD', 'Declarative Sync'], 'important', 3, 'Manage parameterized Kubernetes releases declaratively from Git'],
      ['networking-ingress', 'Reverse Proxies & Container Networking', 'systems', ['Nginx', 'TLS', 'Service Discovery'], 'important', 3, 'Configure reverse proxies, TLS termination, and zero-downtime reloads'],
      ['dora-metrics', 'DORA Delivery Metrics', 'operations', ['Lead Time', 'Change Failure Rate'], 'optional', 4, 'Measure deployment frequency, lead time, CFR, and recovery time'],
      ['chaos-load-testing', 'Load Testing & Resilience Drills', 'quality', ['k6', 'Stress Testing'], 'optional', 4, 'Verify autoscaling and graceful degradation under synthetic peak load'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Linux Automation, Git & Container Craft',
        description: 'Build dependable foundations in Linux internals, scripting, and clean Docker builds.',
        outcome: 'Package services into secure, minimal, reproducible containers.',
        nodes: [
          { code: 'LINUX_BASH', nodeType: 'skill', title: 'Linux Process, Disk & Shell Automation', description: 'Write safe strict-mode scripts and diagnose CPU, memory, and socket limits.', skillId: 'linux-shell', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share a strict-mode Bash automation script with error handling.' },
          { code: 'GIT_RELEASE', nodeType: 'skill', title: 'Trunk-Based Git & Release Versioning', description: 'Enforce lockfiles, semantic releases, and safe revert practices.', skillId: 'git-release-flow', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Document branching, tagging, and rollback workflow.' },
          { code: 'DOCKER_MULTI', nodeType: 'technology', title: 'Multi-Stage Non-Root Docker Builds', description: 'Minimize image size, drop root privileges, and wire container health probes.', skillId: 'docker', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Provide a hardened multi-stage Dockerfile with healthcheck.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · CI/CD Pipelines & Kubernetes Core',
        description: 'Automate build-test-scan pipelines and orchestrate resilient container workloads.',
        outcome: 'Run declarative Kubernetes workloads deployed via automated CI/CD.',
        nodes: [
          { code: 'CICD_GATES', nodeType: 'skill', title: 'Automated CI/CD & Quality Gates', description: 'Pipeline syntax checks, hermetic tests, artifact builds, and environment approvals.', skillId: 'ci-cd-pipelines', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Share a GitHub Actions workflow with test, scan, and deploy stages.' },
          { code: 'K8S_CORE', nodeType: 'technology', title: 'Kubernetes Deployments, Probes & HPA', description: 'Configure readiness/liveness probes, resource requests/limits, and Services.', skillId: 'kubernetes', minHours: 14, maxHours: 22, evidenceType: 'self_report', evidenceDesc: 'Provide Kubernetes manifests with probes, limits, and autoscaling.' },
          { code: 'DEPLOY_STRAT', nodeType: 'skill', title: 'Blue-Green, Canary & Instant Rollbacks', description: 'Minimize change failure blast radius with progressive rollout verification.', skillId: 'deployment-strategies', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Explain canary metrics and automated rollback triggers.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Observability, DevSecOps & Applied Pipeline',
        description: 'Instrument Golden Signals, add supply-chain scanning, and ship an end-to-end delivery pipeline.',
        outcome: 'Deliver an observable, security-gated CI/CD and Kubernetes platform.',
        nodes: [
          { code: 'OBS_SLOS', nodeType: 'technology', title: 'Prometheus, OpenTelemetry & SLO Alerts', description: 'Monitor latency, traffic, errors, and saturation with burn-rate alerts.', skillId: 'observability-slo', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Document SLO definitions, dashboards, and alert rules.' },
          { code: 'DEVSECOPS', nodeType: 'skill', title: 'Supply-Chain Scanning & Secret Hygiene', description: 'Integrate SBOM generation, container CVE gates, and OIDC deployment auth.', skillId: 'devsecops', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Show automated vulnerability and secret scanning checks in CI.' },
          { code: 'PROJ_DELIVERY', nodeType: 'project', title: 'Build an Automated CI/CD + K8s Delivery Platform', description: 'Containerize an app, automate CI tests/scans, deploy to K8s/Helm, and wire Prometheus metrics.', skillId: 'ci-cd-pipelines', minHours: 18, maxHours: 30, evidenceType: 'artifact_reference', evidenceDesc: 'Link GitHub repo with Dockerfile, CI workflows, manifests, and alert configs.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · IaC, SRE Operations & Skill Validation',
        description: 'Automate underlying infrastructure, write SRE runbooks, and pass objective DevOps checks.',
        outcome: 'Prove reliable delivery and incident-handling competency.',
        nodes: [
          { code: 'SRE_INCIDENT', nodeType: 'skill', title: 'SRE Runbooks, MTTR & Blameless Postmortems', description: 'Build actionable on-call runbooks and convert incidents into preventive automation.', skillId: 'incident-sre', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Write an incident response runbook and sample postmortem.' },
          { code: 'ASSESS_DEVOPS', nodeType: 'assessment', title: 'DevOps, Kubernetes & CI/CD Self-Check', description: 'Pass objective checks on Docker, K8s probes, CI/CD gates, SLOs, and rollbacks.', skillId: 'kubernetes', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the DevOps Engineering skill self-check.' },
          { code: 'GITOPS_IAC', nodeType: 'technology', title: 'GitOps Sync & Reproducible IaC Environments', description: 'Combine Terraform environments with declarative Helm/GitOps synchronization.', skillId: 'helm-gitops', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document Helm chart values and GitOps drift reconciliation.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Production Platform Capstone & Defense',
        description: 'Deliver a full production delivery platform with observability and load-verified resilience.',
        outcome: 'Earn verifiable portfolio evidence of end-to-end DevOps ownership.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'Zero-Downtime DevOps Platform Capstone', description: 'Ship IaC provisioning, DevSecOps CI/CD, progressive K8s rollout, SLO dashboards, and rollback drill.', skillId: 'kubernetes', minHours: 24, maxHours: 38, evidenceType: 'artifact_reference', evidenceDesc: 'Submit GitHub repository with IaC, pipelines, dashboards, and load-test evidence.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Delivery Pipeline & Reliability Defense', description: 'Defend deployment strategy, probe configs, secret handling, and failure recovery.', skillId: 'observability-slo', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured DevOps capstone defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse production incident debugging, CI/CD design, and K8s troubleshooting.',
        outcome: 'Enter DevOps/SRE interviews ready to demonstrate operational rigor.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'DevOps & Incident Debugging Mock Interview', description: 'Practice Kubernetes CrashLoop debugging, CI/CD architecture, and SLO design.', skillId: 'incident-sre', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock DevOps technical interview.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'DevOps Portfolio & Hiring Readiness', description: 'Package verified automation repos, runbooks, and DORA impact highlights.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified DevOps portfolio and hiring profile.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 9. PRODUCT MANAGEMENT — Product Manager
  // =========================================================================
  buildTrack({
    prefix: 'PM',
    roleId: 'product-manager',
    title: 'Product Manager',
    aliases: ['Associate Product Manager', 'Technical Product Manager', 'Product Owner'],
    industryId: 'product-management',
    summary: 'Lead product discovery, metric-backed prioritization, crisp PRDs, cross-functional execution, and outcome-driven launches.',
    entryProfile: 'Builders, analysts, and operators developing structured product sense, customer discovery habits, analytics literacy, and execution rigor.',
    targetOutcomes: [
      'Run structured user discovery interviews and synthesize evidence into clear problem statements',
      'Prioritize roadmaps with explicit impact/effort trade-offs, success metrics, and guardrails',
      'Author crisp PRDs and lead engineering/design delivery through measurable GTM launches',
    ],
    roleOverview: {
      headline: 'What does the Product Manager path cover?',
      summary: 'From user discovery and product strategy to PRDs, SQL/funnel analytics, prioritization, and launch execution.',
      suitsIf: [
        'You enjoy aligning user pain points, business viability, and technical feasibility',
        'You communicate clearly in writing and thrive leading cross-functional trade-offs',
      ],
      considerations: [
        'PMs lead through evidence and influence rather than direct authority—written clarity is critical',
      ],
      scopeNote: 'Global v1 track aligned with modern outcome-driven product operating models.',
    },
    primaryRef: ['SVPG Product Management Principles', 'Silicon Valley Product Group', 'https://www.svpg.com/articles/'],
    secondaryRef: ['Atlassian Agile & Product Management Guides', 'Atlassian', 'https://www.atlassian.com/agile/product-management'],
    skills: [
      ['product-discovery', 'User Discovery & Problem Framing', 'product', ['Customer Interviews', 'Opportunity Trees'], 'core', 1, 'Conduct non-leading discovery interviews and separate problems from solutions'],
      ['product-strategy', 'Product Strategy & Positioning', 'product', ['Vision', 'ICP', 'Competitive Analysis'], 'core', 1, 'Define target segments, unique value propositions, and explicit non-goals'],
      ['prioritization-frameworks', 'Prioritization & Trade-off Modeling', 'product', ['RICE', 'Impact vs Effort', 'Sequencing'], 'core', 1, 'Rank initiatives with explicit assumptions, opportunity cost, and risk'],
      ['prd-specifications', 'PRDs & Acceptance Criteria', 'product', ['Product Specs', 'User Stories', 'Edge Cases'], 'core', 1, 'Write concise PRDs specifying scope, edge cases, non-goals, and metrics'],
      ['product-metrics', 'Product Analytics & North Star Metrics', 'analytics', ['Activation', 'Retention', 'Guardrail Metrics'], 'core', 1, 'Instrument event taxonomies and define leading/lagging success metrics'],
      ['experimentation-pm', 'Experimentation & Hypothesis Testing', 'analytics', ['A/B Testing', 'MVP Validation'], 'core', 2, 'Validate risky assumptions cheaply before committing full engineering cycles'],
      ['roadmapping', 'Outcome-Based Roadmapping', 'product', ['Now-Next-Later', 'Quarterly Planning'], 'core', 2, 'Communicate outcome-anchored roadmaps without false-precision feature factories'],
      ['ux-collaboration', 'Design & Prototyping Collaboration', 'design', ['User Flows', 'Wireframe Critique'], 'important', 2, 'Partner with designers on user journeys, usability findings, and scope trims'],
      ['technical-fluency-pm', 'Technical Fluency for PMs', 'engineering', ['APIs', 'Data Models', 'Tech Debt'], 'core', 2, 'Discuss API constraints, latency, migrations, and scope trade-offs fluently'],
      ['gtm-launch', 'Go-To-Market & Launch Execution', 'product', ['Rollout Plans', 'Adoption', 'Enablement'], 'important', 2, 'Coordinate staged rollouts, messaging, support readiness, and post-launch review'],
      ['stakeholder-alignment', 'Stakeholder Alignment & Exec Writing', 'communication', ['Decision Docs', 'Conflict Resolution'], 'core', 2, 'Drive transparent alignment across leadership, sales, design, and engineering'],
      ['sql-for-pm', 'Self-Serve SQL & Funnel Querying', 'analytics', ['SQL', 'Cohort Queries'], 'important', 3, 'Pull basic funnel and retention numbers independently without bottlenecks'],
      ['pricing-monetization', 'Pricing & Monetization Basics', 'business', ['Unit Economics', 'Packaging'], 'optional', 4, 'Evaluate packaging tiers, willingness to pay, and LTV/CAC drivers'],
      ['ai-product-eval', 'AI Product Risk & Evaluation', 'ai', ['AI Evals', 'Human-in-the-Loop'], 'optional', 4, 'Define failure tolerances and user-trust UX for AI-assisted features'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · Discovery, Strategy & Problem Clarity',
        description: 'Learn to uncover real user pain points and articulate crisp product strategy.',
        outcome: 'Frame high-leverage product opportunities grounded in user evidence.',
        nodes: [
          { code: 'DISCOVERY', nodeType: 'skill', title: 'User Discovery & Opportunity Solution Trees', description: 'Run unbiased interviews and map user behaviors to concrete opportunity spaces.', skillId: 'product-discovery', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share an interview guide and synthesized opportunity tree.' },
          { code: 'STRATEGY_ICP', nodeType: 'skill', title: 'Target ICP, Positioning & Strategic Non-Goals', description: 'Define who you serve, why you win, and what you intentionally defer.', skillId: 'product-strategy', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Publish a 1-page product strategy brief with explicit non-goals.' },
          { code: 'METRIC_TAX', nodeType: 'technology', title: 'Product Metrics, Funnels & Event Instrumentation', description: 'Define North Star, activation, retention, and guardrail metrics cleanly.', skillId: 'product-metrics', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Create a metric tree and event tracking plan for a core flow.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Prioritization, Specs & Technical Fluency',
        description: 'Turn validated opportunities into sharp PRDs and collaborative engineering specs.',
        outcome: 'Write execution-ready product specs with explicit trade-offs.',
        nodes: [
          { code: 'PRIORITIZE', nodeType: 'skill', title: 'Prioritization, Sequencing & Trade-Off Rigor', description: 'Evaluate bets by reach, impact, confidence, effort, and strategic risk.', skillId: 'prioritization-frameworks', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Document a scored prioritization matrix with stated assumptions.' },
          { code: 'PRD_CRAFT', nodeType: 'technology', title: 'Crisp PRDs, Edge Cases & Acceptance Criteria', description: 'Specify user flows, failure states, telemetry, and clear definition of done.', skillId: 'prd-specifications', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Author a complete PRD including edge cases and rollout criteria.' },
          { code: 'TECH_FLUENCY', nodeType: 'skill', title: 'API, Data-Model & Engineering Trade-Off Fluency', description: 'Collaborate effectively with engineers on scoping, migrations, and tech debt.', skillId: 'technical-fluency-pm', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document technical constraints and MVP scope cuts for a feature spec.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Experimentation, Roadmaps & Applied Spec',
        description: 'Validate risky bets with experiments and deliver a full product discovery-to-PRD package.',
        outcome: 'Ship a realistic, evidence-backed product specification portfolio piece.',
        nodes: [
          { code: 'EXP_DESIGN', nodeType: 'technology', title: 'Experimentation & MVP Validation Plans', description: 'Define falsifiable hypotheses, sample guardrails, and ship/iterate criteria.', skillId: 'experimentation-pm', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Write an experiment brief defining primary and guardrail thresholds.' },
          { code: 'ROADMAP_OUT', nodeType: 'skill', title: 'Outcome Roadmaps & Stakeholder Alignment', description: 'Align engineering, design, and leadership around quarterly outcomes.', skillId: 'roadmapping', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Build a Now-Next-Later outcome roadmap with dependency callouts.' },
          { code: 'PROJ_PRD_CASE', nodeType: 'project', title: 'End-to-End Feature Discovery & PRD Package', description: 'Deliver user research synthesis, wireflow scope, PRD, metric plan, and rollout checklist.', skillId: 'prd-specifications', minHours: 16, maxHours: 26, evidenceType: 'artifact_reference', evidenceDesc: 'Link a published portfolio case study or repository with full PRD package.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Analytics Depth, GTM & Validation',
        description: 'Strengthen self-serve analytics, launch orchestration, and objective PM decision checks.',
        outcome: 'Validate product judgment across metrics, specs, and GTM execution.',
        nodes: [
          { code: 'GTM_LAUNCH', nodeType: 'skill', title: 'Staged Rollouts, GTM & Launch Retrospectives', description: 'Coordinate beta cohorts, launch messaging, support readiness, and post-launch metrics.', skillId: 'gtm-launch', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Create a staged rollout and launch-readiness checklist.' },
          { code: 'ASSESS_PM', nodeType: 'assessment', title: 'Product Discovery, Metrics & Prioritization Check', description: 'Pass objective checks on discovery bias, metric traps, PRDs, and experiment rigor.', skillId: 'product-discovery', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the Product Management skill self-check.' },
          { code: 'SQL_FUNNEL', nodeType: 'technology', title: 'Self-Serve SQL Funnel & Cohort Diagnostics', description: 'Query activation and retention slices independently to test product hypotheses.', skillId: 'sql-for-pm', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Share SQL queries diagnosing an activation funnel bottleneck.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · Product Strategy Capstone & Critique Defense',
        description: 'Deliver a comprehensive 0-to-1 or growth product case and defend every trade-off.',
        outcome: 'Build hiring-manager-grade proof of product judgment and execution.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: '0-to-1 / Growth Product Strategy Capstone', description: 'Publish a full product tear-down, discovery synthesis, prioritized roadmap, PRD, and GTM launch plan.', skillId: 'product-strategy', minHours: 22, maxHours: 34, evidenceType: 'artifact_reference', evidenceDesc: 'Submit published capstone case study URL or GitHub documentation repo.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Product Trade-Off & Metric Defense', description: 'Defend target user prioritization, scope cuts, guardrail metrics, and launch risks.', skillId: 'prioritization-frameworks', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured product strategy defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse product sense, execution/metric cases, and cross-functional leadership rounds.',
        outcome: 'Enter PM interviews with structured frameworks and verified product artifacts.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Product Sense & Execution Mock Interview', description: 'Practice product design, metric drops, and prioritization trade-offs under rubric feedback.', skillId: 'product-metrics', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock Product Manager interview session.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'PM Portfolio & Hiring Readiness', description: 'Align published product case studies, metrics impact, and resume bullets for PM roles.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified PM portfolio and application readiness.' },
        ],
      },
    ],
  }),

  // =========================================================================
  // 10. UI/UX DESIGN — UI/UX Designer
  // =========================================================================
  buildTrack({
    prefix: 'UX',
    roleId: 'ui-ux-designer',
    title: 'UI/UX Designer',
    aliases: ['Product Designer', 'UX Designer', 'Interaction Designer'],
    industryId: 'ui-ux-design',
    summary: 'Design intuitive, accessible, high-craft digital products through user research, information architecture, Figma systems, and usability testing.',
    entryProfile: 'Designers developing rigorous user research habits, interaction design craft, accessible UI systems, and seamless engineering handoff.',
    targetOutcomes: [
      'Plan and synthesize user research and moderated usability tests into concrete design changes',
      'Architect clean information hierarchies, responsive wireframes, and interactive Figma prototypes',
      'Build WCAG 2.2 AA accessible design systems with reusable tokens and crisp developer specs',
    ],
    roleOverview: {
      headline: 'What does the UI/UX Designer path cover?',
      summary: 'From user research and information architecture to Figma design systems, prototyping, accessibility, and usability validation.',
      suitsIf: [
        'You combine empathy for real users with visual rigor, typography, and interaction clarity',
        'You enjoy iterating designs through usability evidence and partnering closely with engineers',
      ],
      considerations: [
        'Great portfolios explain WHY decisions were made and what changed after user testing—not just pretty screens',
      ],
      scopeNote: 'Global v1 track aligned with WCAG 2.2 AA, Nielsen usability heuristics, and Figma design systems.',
    },
    primaryRef: ['Nielsen Norman Group UX Foundations', 'Nielsen Norman Group', 'https://www.nngroup.com/articles/ten-usability-heuristics/'],
    secondaryRef: ['W3C WCAG 2.2 Quick Reference', 'W3C WAI', 'https://www.w3.org/WAI/WCAG22/quickref/'],
    skills: [
      ['user-research', 'User Research & Synthesis', 'design', ['Interviews', 'Journey Mapping', 'Personas'], 'core', 1, 'Run structured research sessions and synthesize findings into actionable themes'],
      ['information-architecture', 'Information Architecture & Flows', 'design', ['IA', 'Task Flows', 'Navigation'], 'core', 1, 'Organize complex navigation and multi-step flows to minimize cognitive load'],
      ['wireframing-prototyping', 'Wireframing & Interactive Prototyping', 'design', ['Low-Fi Flows', 'Figma Prototypes'], 'core', 1, 'Iterate rapidly from low-fi flows to clickable prototypes covering edge states'],
      ['visual-hierarchy', 'Visual Design, Typography & Spacing', 'design', ['Grid Systems', 'Typography', 'Hierarchy'], 'core', 1, 'Apply deliberate type scales, alignment grids, and scannable visual hierarchy'],
      ['figma-systems', 'Figma Auto-Layout & Components', 'tooling', ['Figma', 'Variants', 'Variables'], 'core', 1, 'Build responsive auto-layout components, variants, and semantic variables'],
      ['design-systems', 'Design Systems & Token Architecture', 'design', ['Design Tokens', 'Component Docs'], 'core', 2, 'Maintain reusable primitives, states, and light/dark semantic tokens'],
      ['accessibility-wcag', 'Accessibility & Inclusive Design (WCAG 2.2)', 'design', ['WCAG', 'Contrast', 'Focus States', 'Touch Targets'], 'core', 2, 'Verify 4.5:1 contrast, non-color state cues, keyboard order, and 44px targets'],
      ['usability-testing', 'Usability Testing & Heuristic Audits', 'design', ['Moderated Testing', 'Task Success', 'Heuristics'], 'core', 2, 'Test prototypes with real tasks, measure friction, and document iterations'],
      ['interaction-states', 'Micro-Interactions & Edge States', 'design', ['Empty States', 'Error Recovery', 'Loading'], 'core', 2, 'Design complete state matrices: empty, loading, error, validation, and success'],
      ['responsive-mobile-ux', 'Responsive & Mobile-First Design', 'design', ['Mobile UX', 'Breakpoints', 'Drawers'], 'important', 2, 'Adapt dense desktop workflows cleanly into ergonomic mobile layouts'],
      ['developer-handoff', 'Engineering Handoff & CSS Literacy', 'collaboration', ['Design Specs', 'HTML/CSS Basics', 'QA'], 'core', 2, 'Deliver unambiguous spacing/token specs and run visual QA with engineers'],
      ['ux-writing', 'UX Writing & Microcopy Clarity', 'communication', ['Microcopy', 'Error Messages'], 'important', 3, 'Write concise, action-oriented labels, helper copy, and recovery messages'],
      ['product-metrics-ux', 'UX Metrics & Impact Measurement', 'analytics', ['Task Completion', 'SUS', 'Funnel Drop-off'], 'important', 3, 'Connect design improvements to measurable activation or task-time outcomes'],
      ['motion-design-ux', 'Purposeful UI Motion & Reduced Motion', 'design', ['Transitions', 'Reduced Motion'], 'optional', 4, 'Use subtle spatial transitions while respecting reduced-motion preferences'],
    ],
    stages: [
      {
        stageId: 'stage-1',
        title: 'Stage 1 · User Research, IA & Visual Foundations',
        description: 'Build strong user-centered research, task-flow, and visual hierarchy fundamentals.',
        outcome: 'Map user problems cleanly into clear information architecture and layouts.',
        nodes: [
          { code: 'USER_RESEARCH', nodeType: 'skill', title: 'User Interviews, Journey Maps & Synthesis', description: 'Plan unbiased research scripts and synthesize friction points into user journeys.', skillId: 'user-research', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share a research synthesis brief and current-state user journey map.' },
          { code: 'INFO_ARCH', nodeType: 'skill', title: 'Information Architecture & End-to-End Task Flows', description: 'Structure clear navigation, mental models, and branching happy/error flows.', skillId: 'information-architecture', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Document site map and annotated task flows for a core user goal.' },
          { code: 'VISUAL_HIER', nodeType: 'technology', title: 'Typography, Grid Rhythm & Visual Hierarchy', description: 'Establish disciplined type scales, spacing grids, and clear primary actions.', skillId: 'visual-hierarchy', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Present before/after hierarchy and spacing critique screens.' },
        ],
      },
      {
        stageId: 'stage-2',
        title: 'Stage 2 · Figma Craft, Prototyping & Accessibility',
        description: 'Master responsive Figma architecture, complete interaction states, and WCAG 2.2 AA.',
        outcome: 'Create accessible, interactive prototypes covering every UI state.',
        nodes: [
          { code: 'FIGMA_COMP', nodeType: 'technology', title: 'Figma Auto-Layout, Variants & Semantic Tokens', description: 'Build responsive components with light/dark token variables and clean naming.', skillId: 'figma-systems', minHours: 12, maxHours: 18, evidenceType: 'self_report', evidenceDesc: 'Share a component library sheet showcasing variants and auto-layout.' },
          { code: 'EDGE_STATES', nodeType: 'skill', title: 'Interactive Prototyping & Complete Edge States', description: 'Design empty, loading, validation-error, permission, and mobile drawer states.', skillId: 'interaction-states', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Document a complete state matrix for a core interactive workflow.' },
          { code: 'WCAG_A11Y', nodeType: 'skill', title: 'WCAG 2.2 AA Accessibility & Contrast Discipline', description: 'Guarantee contrast ratios, keyboard focus rings, non-color cues, and tap sizes.', skillId: 'accessibility-wcag', minHours: 8, maxHours: 14, evidenceType: 'self_report', evidenceDesc: 'Run an accessibility checklist audit on key product screens.' },
        ],
      },
      {
        stageId: 'stage-3',
        title: 'Stage 3 · Design Systems, Usability Testing & Applied Flow',
        description: 'Validate designs with real usability testing and assemble a scalable system.',
        outcome: 'Deliver a usability-tested interactive product flow and component system.',
        nodes: [
          { code: 'DESIGN_SYS', nodeType: 'technology', title: 'Scalable Design System Documentation', description: 'Define usage guidelines, spacing tokens, and do/don’t component patterns.', skillId: 'design-systems', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Publish design token documentation and component guidelines.' },
          { code: 'USABILITY_TEST', nodeType: 'skill', title: 'Moderated Usability Testing & Heuristic Audits', description: 'Run task-based tests, log failure points, and quantify iteration improvements.', skillId: 'usability-testing', minHours: 10, maxHours: 16, evidenceType: 'self_report', evidenceDesc: 'Share usability test tasks, observed friction, and resulting design fixes.' },
          { code: 'PROJ_UX_REDESIGN', nodeType: 'project', title: 'Research-Backed Multi-Screen Flow Redesign', description: 'Redesign a complex desktop + mobile flow backed by research synthesis and usability tests.', skillId: 'wireframing-prototyping', minHours: 18, maxHours: 28, evidenceType: 'artifact_reference', evidenceDesc: 'Link interactive prototype and documented before/after UX case study.' },
        ],
      },
      {
        stageId: 'stage-4',
        title: 'Stage 4 · Engineering Handoff, Metrics & Validation',
        description: 'Bridge design-to-code handoff cleanly and verify UX/accessibility mastery.',
        outcome: 'Ship engineer-ready specs tied to measurable usability outcomes.',
        nodes: [
          { code: 'DEV_HANDOFF', nodeType: 'skill', title: 'Developer Handoff, CSS Literacy & Visual QA', description: 'Annotate responsive behavior, flex/grid intent, and run implementation QA.', skillId: 'developer-handoff', minHours: 8, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Share an engineer-ready redline spec and QA feedback checklist.' },
          { code: 'ASSESS_UX', nodeType: 'assessment', title: 'UI/UX, Accessibility & Research Self-Check', description: 'Pass objective checks on WCAG 2.2, usability heuristics, IA, and design systems.', skillId: 'accessibility-wcag', minHours: 2, maxHours: 4, evidenceType: 'self_report', evidenceDesc: 'Complete the UI/UX Design skill self-check.' },
          { code: 'UX_METRICS', nodeType: 'technology', title: 'UX Microcopy & Product Impact Measurement', description: 'Pair crisp error/action copy with task-completion and funnel tracking.', skillId: 'product-metrics-ux', minHours: 6, maxHours: 10, evidenceType: 'self_report', evidenceDesc: 'Define usability success metrics and microcopy improvements.' },
        ],
      },
      {
        stageId: 'stage-5',
        title: 'Stage 5 · End-to-End Product Design Capstone & Critique',
        description: 'Produce a flagship end-to-end UX case study and defend your design decisions.',
        outcome: 'Earn portfolio-ready proof of end-to-end product design ownership.',
        nodes: [
          { code: 'PROJ_CAPSTONE', nodeType: 'project', title: 'End-to-End Product Design & System Capstone', description: 'Deliver research findings, IA, responsive Figma system, WCAG audit, usability test iterations, and dev handoff.', skillId: 'design-systems', minHours: 24, maxHours: 38, evidenceType: 'artifact_reference', evidenceDesc: 'Submit published UX case study URL with interactive prototype and system specs.' },
          { code: 'ASSESS_DEFENSE', nodeType: 'assessment', title: 'Design Critique & Rationale Defense', description: 'Defend problem framing, rejected layout options, accessibility fixes, and user-test pivots.', skillId: 'usability-testing', minHours: 2, maxHours: 5, evidenceType: 'self_report', evidenceDesc: 'Complete structured design critique defense.' },
        ],
      },
      {
        stageId: 'stage-6',
        title: 'Stage 6 · Interview & Job Readiness',
        description: 'Rehearse portfolio walkthroughs, app critiques, and whiteboard design exercises.',
        outcome: 'Enter UI/UX & Product Designer interviews ready to lead compelling critiques.',
        nodes: [
          { code: 'INTERVIEW_PREP', nodeType: 'interview_readiness', title: 'Portfolio Critique & Whiteboard Mock Interview', description: 'Practice structured design critiques, accessibility trade-offs, and research storytelling.', skillId: 'usability-testing', minHours: 6, maxHours: 12, evidenceType: 'self_report', evidenceDesc: 'Complete a mock UI/UX Design interview session.' },
          { code: 'JOB_READY', nodeType: 'job_readiness', title: 'Design Portfolio & Hiring Readiness', description: 'Finalize scannable case studies, accessible live portfolio, and role-aligned resume.', skillId: null, minHours: 4, maxHours: 8, evidenceType: 'artifact_reference', evidenceDesc: 'Confirm verified design portfolio and hiring readiness.' },
        ],
      },
    ],
  }),
]);
