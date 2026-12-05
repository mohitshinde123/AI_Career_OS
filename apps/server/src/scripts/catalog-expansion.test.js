import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose from 'mongoose';
import { AssessmentTemplate } from '../models/AssessmentTemplate.js';
import { AuditEvent } from '../models/AuditEvent.js';
import { Industry } from '../models/Industry.js';
import { IndustryTrendSnapshot } from '../models/IndustryTrendSnapshot.js';
import { Role } from '../models/Role.js';
import { RolePathVersion } from '../models/RolePathVersion.js';
import { RoleRoadmapDefinition } from '../models/RoleRoadmapDefinition.js';
import { RoleRoadmapEdge } from '../models/RoleRoadmapEdge.js';
import { RoleRoadmapNode } from '../models/RoleRoadmapNode.js';
import { RoleSkillRequirement } from '../models/RoleSkillRequirement.js';
import { Skill } from '../models/Skill.js';
import { publicIndustry } from '../modules/industries/industry.service.js';
import { SEEDED_ASSESSMENT_TEMPLATES } from '../modules/assessments/assessment-banks.seed.js';
import { resolveTemplateForSkill } from '../modules/assessments/assessment.service.js';
import {
  evaluateTurnDeterministically,
  generateDeterministicInterviewPlan,
  resolveDomainInterviewProfile,
} from '../modules/interviews/interview-rubric.engine.js';
import {
  grantPlatformAdminRole,
  parseClerkUserIdArg,
  validateClerkUserId,
} from './bootstrap-platform-admin.js';
import { CATALOG_EXPANSION_TRACKS } from './catalog-expansion-tracks.data.js';
import {
  CATALOG_INDUSTRIES,
  CATALOG_INDUSTRY_TRENDS,
  CATALOG_REVIEW_DATE,
  CATALOG_TREND_EXPIRES_AT,
} from './catalog-expansion-trends.data.js';
import { validateExpansionCatalogInMemory } from './publish-all-industries-catalog.js';

const EXPECTED_INDUSTRY_IDS = [
  'software-engineering',
  'data-science',
  'artificial-intelligence',
  'cybersecurity',
  'cloud-engineering',
  'devops',
  'product-management',
  'ui-ux-design',
];

const EXPECTED_NEW_ROLE_IDS = [
  'backend-engineer',
  'frontend-engineer',
  'data-scientist',
  'data-analyst',
  'ai-ml-engineer',
  'cybersecurity-analyst',
  'cloud-engineer',
  'devops-engineer',
  'product-manager',
  'ui-ux-designer',
];

const REQUIRED_NODE_TYPES = [
  'skill',
  'technology',
  'project',
  'assessment',
  'interview_readiness',
  'job_readiness',
];

test('Catalog covers all 8 Blueprint v2 industries and 24 non-expired reviewed trend snapshots passing strict Mongoose validation', () => {
  assert.equal(CATALOG_INDUSTRIES.length, 8);
  assert.deepEqual(
    CATALOG_INDUSTRIES.map((i) => i.industryId),
    EXPECTED_INDUSTRY_IDS,
  );

  for (const ind of CATALOG_INDUSTRIES) {
    const doc = new Industry({
      ...ind,
      lifecycle: 'published',
      contentVersion: 1,
      reviewedAt: CATALOG_REVIEW_DATE,
      sourceReferences: [
        {
          title: 'TalentBridge Blueprint v2',
          publisher: 'TalentBridge',
          url: 'https://talentbridge.app/blueprint-v2',
          checkedAt: CATALOG_REVIEW_DATE,
          usageNotes: 'Approved industry scope',
        },
      ],
    });
    assert.equal(doc.validateSync(), undefined, `Industry ${ind.industryId} failed schema validation`);
  }

  assert.equal(CATALOG_INDUSTRY_TRENDS.length, 24);
  const now = new Date();
  assert.ok(CATALOG_TREND_EXPIRES_AT > now, 'Trend snapshots must expire in the future');

  for (const industryId of EXPECTED_INDUSTRY_IDS) {
    const matching = CATALOG_INDUSTRY_TRENDS.filter((t) => t.industryId === industryId);
    assert.equal(matching.length, 3, `Expected 3 trend snapshots for ${industryId}`);
    assert.deepEqual(
      matching.map((t) => t.trendType).sort(),
      ['compensation', 'growth', 'skills'],
    );
    for (const trend of matching) {
      const doc = new IndustryTrendSnapshot({
        ...trend,
        lifecycle: 'published',
        checkedAt: CATALOG_REVIEW_DATE,
        expiresAt: CATALOG_TREND_EXPIRES_AT,
        reviewedAt: CATALOG_REVIEW_DATE,
      });
      assert.equal(
        doc.validateSync(),
        undefined,
        `Trend snapshot ${industryId}/${trend.trendType} failed strict schema validation`,
      );
    }
  }
});

test('All 10 expansion tracks cover all 8 industries (11 total with full-stack-developer) and pass publication DAG + stage validation', () => {
  assert.equal(CATALOG_EXPANSION_TRACKS.length, 10);
  assert.deepEqual(
    CATALOG_EXPANSION_TRACKS.map((t) => t.roleId),
    EXPECTED_NEW_ROLE_IDS,
  );
  assert.ok(
    !CATALOG_EXPANSION_TRACKS.some((t) => t.roleId === 'full-stack-developer'),
    'full-stack-developer must remain untouched by expansion tracks',
  );

  // Count total live tracks across all 8 industries (including existing full-stack-developer)
  const countsByIndustry = new Map([['software-engineering', 1]]);
  for (const track of CATALOG_EXPANSION_TRACKS) {
    countsByIndustry.set(track.industryId, (countsByIndustry.get(track.industryId) || 0) + 1);
  }
  for (const industryId of EXPECTED_INDUSTRY_IDS) {
    assert.ok(
      (countsByIndustry.get(industryId) || 0) >= 1,
      `Industry ${industryId} must have at least 1 live published track`,
    );
  }
  assert.equal(countsByIndustry.get('software-engineering'), 3);
  assert.equal(countsByIndustry.get('data-science'), 2);

  const results = validateExpansionCatalogInMemory(CATALOG_EXPANSION_TRACKS);
  assert.equal(results.length, 10);
  for (const res of results) {
    assert.equal(
      res.valid,
      true,
      `Track ${res.roleId} failed graph/stage validation: ${JSON.stringify({ graphErrors: res.graphErrors, stageErrors: res.stageErrors })}`,
    );
    assert.equal(res.stageCount, 6, `${res.roleId} must define exactly 6 stages`);
    assert.ok(res.nodeCount >= 14 && res.nodeCount <= 18, `${res.roleId} must have 14-18 nodes (got ${res.nodeCount})`);
    assert.ok(res.skillCount >= 12 && res.skillCount <= 18, `${res.roleId} must have 12-18 skills (got ${res.skillCount})`);
  }
});

test('Every document in all 10 expansion tracks passes strict Mongoose schema validation with zero unknown fields', () => {
  const fakePathId = new mongoose.Types.ObjectId();
  const fakeDefId = new mongoose.Types.ObjectId();

  for (const track of CATALOG_EXPANSION_TRACKS) {
    // Verify all 6 node families are represented
    const nodeTypes = new Set(track.nodes.map((n) => n.nodeType));
    for (const requiredType of REQUIRED_NODE_TYPES) {
      assert.ok(nodeTypes.has(requiredType), `${track.roleId} is missing nodeType "${requiredType}"`);
    }

    assert.equal(new Role(track.role).validateSync(), undefined, `Role ${track.roleId} invalid`);
    assert.equal(new RolePathVersion(track.pathVersion).validateSync(), undefined, `RolePathVersion ${track.roleId} invalid`);

    for (const skill of track.skills) {
      assert.equal(new Skill(skill).validateSync(), undefined, `Skill ${skill.skillId} in ${track.roleId} invalid`);
    }

    for (const req of track.requirements) {
      assert.equal(
        new RoleSkillRequirement({ ...req, rolePathVersionId: fakePathId }).validateSync(),
        undefined,
        `RoleSkillRequirement ${req.skillId} in ${track.roleId} invalid`,
      );
    }

    assert.equal(
      new RoleRoadmapDefinition({
        ...track.roadmapDefinition,
        rolePathVersionId: fakePathId,
      }).validateSync(),
      undefined,
      `RoleRoadmapDefinition ${track.roleId} invalid`,
    );

    for (const node of track.nodes) {
      assert.equal(
        new RoleRoadmapNode({
          ...node,
          definitionId: fakeDefId,
          rolePathVersionId: fakePathId,
          graphVersion: 1,
        }).validateSync(),
        undefined,
        `RoleRoadmapNode ${node.nodeId} in ${track.roleId} invalid`,
      );
    }

    for (const edge of track.edges) {
      assert.equal(
        new RoleRoadmapEdge({
          ...edge,
          definitionId: fakeDefId,
          rolePathVersionId: fakePathId,
          graphVersion: 1,
        }).validateSync(),
        undefined,
        `RoleRoadmapEdge ${edge.edgeId} in ${track.roleId} invalid`,
      );
    }
  }
});

test('Phase 9 assessment banks validate strictly and resolve non-SWE domain skills accurately', () => {
  assert.ok(SEEDED_ASSESSMENT_TEMPLATES.length >= 15, 'Expected original + 7 multi-domain templates');

  for (const tpl of SEEDED_ASSESSMENT_TEMPLATES) {
    const doc = new AssessmentTemplate(tpl);
    assert.equal(doc.validateSync(), undefined, `AssessmentTemplate ${tpl.templateKey} failed strict validation`);
  }

  const domainChecks = [
    ['statistics-probability', 'skill_data_science_stats_v1'],
    ['experimentation-ab-testing', 'skill_data_science_stats_v1'],
    ['bi-dashboards', 'skill_data_science_stats_v1'],
    ['machine-learning', 'skill_ai_ml_systems_v1'],
    ['rag-retrieval', 'skill_ai_ml_systems_v1'],
    ['deep-learning-pytorch', 'skill_ai_ml_systems_v1'],
    ['owasp-appsec', 'skill_cybersecurity_ops_v1'],
    ['siem-log-triage', 'skill_cybersecurity_ops_v1'],
    ['incident-response', 'skill_cybersecurity_ops_v1'],
    ['cloud-networking', 'skill_cloud_infrastructure_v1'],
    ['terraform-iac', 'skill_cloud_infrastructure_v1'],
    ['kubernetes', 'skill_devops_kubernetes_v1'],
    ['observability-slo', 'skill_devops_kubernetes_v1'],
    ['product-discovery', 'skill_product_management_v1'],
    ['prd-specifications', 'skill_product_management_v1'],
    ['accessibility-wcag', 'skill_ui_ux_design_v1'],
    ['usability-testing', 'skill_ui_ux_design_v1'],
  ];

  for (const [skillId, expectedKey] of domainChecks) {
    const resolved = resolveTemplateForSkill(SEEDED_ASSESSMENT_TEMPLATES, { skillId });
    assert.equal(
      resolved?.templateKey,
      expectedKey,
      `Expected skill "${skillId}" to resolve to "${expectedKey}", got "${resolved?.templateKey}"`,
    );
  }
});

test('Phase 10 interview rubric engine generates domain-native plans and evaluates non-SWE roles cleanly', () => {
  const nonSweCases = [
    { roleId: 'data-scientist', roleTitle: 'Data Scientist', expectedDomain: 'data_science', sampleAnswer: 'First, I verify SQL table grain and join cardinality in PostgreSQL so one-to-many joins never cause fan-out or data leakage across cohorts. Second, I define a clear primary conversion metric alongside guardrail retention metrics and check distribution assumptions in Python. Before reading significance, I run Sample Ratio Mismatch (SRM) checks and avoid peeking by committing sample size upfront. In my churn pipeline dataset and executive dashboard, this trade-off prevented false positives and validated real measurable lift.' },
    { roleId: 'ai-ml-engineer', roleTitle: 'AI / ML Engineer', expectedDomain: 'ai_ml', sampleAnswer: 'First, I build a hybrid retrieval pipeline combining vector embeddings with lexical BM25 and strict citation grounding so exact identifiers never hallucinate. Instead of blind fine-tuning, I evaluate this trade-off on a versioned golden evaluation dataset measuring recall, faithfulness, and p95 latency cost. Then I enforce strict JSON schema validation, prompt-injection guardrails, and deterministic fallback paths verified in CI before deploying my RAG service.' },
    { roleId: 'cybersecurity-analyst', roleTitle: 'Cybersecurity Analyst', expectedDomain: 'cybersecurity', sampleAnswer: 'First, I inspect SIEM authentication logs to contain the compromised account by revoking active sessions and isolating the host while preserving forensic evidence instead of wiping immediately. Second, during STRIDE threat modeling and OWASP AppSec audits in our production repository, I enforce server-side owner scoping to block IDOR, parameterized queries against SQL injection, strict SSRF allowlists, and least-privilege IAM roles—explicitly balancing alert-fatigue trade-offs against blast radius and verifying fixes with regression tests.' },
    { roleId: 'cloud-engineer', roleTitle: 'Cloud Engineer', expectedDomain: 'cloud', sampleAnswer: 'First, I segment the VPC so only the load balancer sits in public subnets while application and database tiers stay in private subnets protected by least-privilege IAM and short-lived OIDC credentials. Second, using modular Terraform with remote state locking, I evaluate the trade-off between multi-AZ failover and warm-standby to meet RPO and RTO targets while enforcing KMS encryption, backup verification drills, and FinOps cost tagging across staging and production.' },
    { roleId: 'devops-engineer', roleTitle: 'DevOps Engineer', expectedDomain: 'devops', sampleAnswer: 'First, I package services using multi-stage non-root Docker images and configure Kubernetes readiness and liveness probes with strict memory limits so OOMKilled pods never black-hole traffic. Second, in our CI/CD pipeline I enforce hermetic tests and supply-chain security gates, choosing canary rollouts over big-bang deploys as a safety trade-off with automated rollback on Prometheus SLO burn-rate alerts, followed by blameless postmortems.' },
    { roleId: 'product-manager', roleTitle: 'Product Manager', expectedDomain: 'product', sampleAnswer: 'First, I run unbiased past-behavior discovery interviews to separate real user pain from feature requests before writing a crisp PRD. Second, I document the target ICP, explicit non-goals, edge cases, and primary activation plus guardrail retention metrics. Instead of shipping unvalidated bets, I weigh confidence, impact, and engineering effort trade-offs to align stakeholders around a scoped MVP experiment verified against funnel cohort data.' },
    { roleId: 'ui-ux-designer', roleTitle: 'UI/UX Designer', expectedDomain: 'design', sampleAnswer: 'First, I synthesize user research into clean information architecture and responsive Figma components built on semantic light/dark design tokens. Second, I verify WCAG 2.2 AA 4.5:1 contrast, non-color error cues, keyboard focus order, 44px touch targets, and complete empty, loading, and error edge states. Instead of shipping untested custom patterns, I weigh design-system consistency trade-offs using moderated usability testing before engineering handoff and QA.' },
  ];

  for (const tc of nonSweCases) {
    const profile = resolveDomainInterviewProfile(tc.roleId, tc.roleTitle);
    assert.equal(profile?.key, tc.expectedDomain);

    const plan = generateDeterministicInterviewPlan({
      sessionType: 'technical',
      difficulty: 'intermediate',
      roleId: tc.roleId,
      roleTitle: tc.roleTitle,
      totalTurns: 4,
    });
    assert.equal(plan.length, 4);
    assert.ok(plan[0].promptText.includes(tc.roleTitle));

    const evaluation = evaluateTurnDeterministically(plan[0], tc.sampleAnswer, {});
    assert.ok(evaluation.score >= 60, `Expected strong grounded score for ${tc.roleId}, got ${evaluation.score}`);
    assert.equal(evaluation.quoteVerified, true);
    assert.ok(evaluation.verbatimQuote.length > 10);
  }

  // SWE roles stay on default SWE profile
  assert.equal(resolveDomainInterviewProfile('full-stack-developer', 'Full-Stack Developer'), null);
  assert.equal(resolveDomainInterviewProfile('backend-engineer', 'Backend Engineer'), null);
  assert.equal(resolveDomainInterviewProfile('frontend-engineer', 'Frontend Engineer'), null);
});

test('bootstrap-platform-admin parses args, validates Clerk IDs, grants platform_admin idempotently, and logs PII-free AuditEvent', async () => {
  assert.equal(parseClerkUserIdArg(['--clerk-user-id=user_2AbCdEfGh123']), 'user_2AbCdEfGh123');
  assert.equal(parseClerkUserIdArg(['--clerk-user-id', 'user_2AbCdEfGh123']), 'user_2AbCdEfGh123');
  assert.equal(parseClerkUserIdArg([], { TALENTBRIDGE_ADMIN_CLERK_USER_ID: 'user_2EnvAdmin999' }), 'user_2EnvAdmin999');

  assert.throws(() => validateClerkUserId(''), /Missing Clerk user ID/);
  assert.throws(() => validateClerkUserId('not-a-clerk-id'), /Invalid Clerk user ID/);
  assert.equal(validateClerkUserId('user_2ValidClerkId99'), 'user_2ValidClerkId99');

  const fakeUserId = new mongoose.Types.ObjectId();
  let savedCount = 0;
  const fakeUser = {
    _id: fakeUserId,
    clerkUserId: 'user_2ValidClerkId99',
    roles: ['candidate'],
    async save() {
      savedCount += 1;
      return this;
    },
  };

  const createdAudits = [];
  const fakeModels = {
    User: {
      async findOne(filter) {
        return filter.clerkUserId === fakeUser.clerkUserId ? fakeUser : null;
      },
    },
    AuditEvent: {
      async create(payload) {
        const doc = new AuditEvent(payload);
        assert.equal(doc.validateSync(), undefined, 'AuditEvent from bootstrap:admin must pass strict validation');
        createdAudits.push(payload);
        return doc;
      },
    },
  };

  const first = await grantPlatformAdminRole('user_2ValidClerkId99', { models: fakeModels });
  assert.equal(first.changed, true);
  assert.equal(first.auditRecorded, true);
  assert.deepEqual(first.roles, ['candidate', 'platform_admin']);
  assert.equal(savedCount, 1);
  assert.equal(createdAudits.length, 1);
  assert.equal(createdAudits[0].action, 'user_roles_updated');
  assert.equal(createdAudits[0].targetType, 'user');
  assert.equal(createdAudits[0].targetId, String(fakeUserId));
  assert.equal('clerkUserId' in createdAudits[0].metadata, false);
  assert.equal('email' in createdAudits[0].metadata, false);

  // Second run is strictly idempotent
  const second = await grantPlatformAdminRole('user_2ValidClerkId99', { models: fakeModels });
  assert.equal(second.changed, false);
  assert.equal(second.auditRecorded, false);
  assert.equal(savedCount, 1);
  assert.equal(createdAudits.length, 1);
});

test('publicIndustry returns both roleCount and publishedRoleCount consistently', () => {
  const mapped = publicIndustry(
    {
      industryId: 'data-science',
      slug: 'data-science',
      name: 'Data Science',
      summary: 'Turn data into insights.',
      description: 'Analytics and statistical modeling.',
      iconKey: 'database',
      contentVersion: 1,
    },
    2,
  );
  assert.equal(mapped.roleCount, 2);
  assert.equal(mapped.publishedRoleCount, 2);
});
