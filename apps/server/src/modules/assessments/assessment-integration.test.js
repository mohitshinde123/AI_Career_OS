import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { AssessmentAttempt } from '../../models/AssessmentAttempt.js';
import { AssessmentTemplate } from '../../models/AssessmentTemplate.js';
import { apiRouter } from '../../routes/index.js';
import {
  attemptIdParamSchema,
  createAttemptSchema,
  listAttemptsQuerySchema,
  submitAttemptSchema,
} from './assessment.schemas.js';
import {
  AssessmentError,
  reserveAssessmentAttemptQuota,
  resolveTemplateForSkill,
} from './assessment.service.js';
import { SEEDED_ASSESSMENT_TEMPLATES } from './assessment-banks.seed.js';
import { computeNextBestAction } from '../next-best-action/next-best-action-engine.js';
import { computePortfolioReadiness } from '../evidence/portfolio-readiness.engine.js';

test('Seeded assessment templates are structurally sound with valid answer keys', () => {
  assert.ok(SEEDED_ASSESSMENT_TEMPLATES.length >= 7);

  const projectTpl = SEEDED_ASSESSMENT_TEMPLATES.find((t) => t.kind === 'project_explanation');
  assert.ok(projectTpl);
  const rubricSum = projectTpl.rubricCriteria.reduce((acc, c) => acc + c.weight, 0);
  assert.equal(rubricSum, 100);

  const skillTpls = SEEDED_ASSESSMENT_TEMPLATES.filter((t) => t.kind === 'skill_self_check');
  assert.ok(skillTpls.length >= 6);
  for (const tpl of skillTpls) {
    assert.ok(tpl.items.length >= tpl.questionCount, `${tpl.templateKey} must have enough questions for rotation`);
    for (const item of tpl.items) {
      assert.ok(item.options.length >= 3);
      assert.ok(
        item.options.some((opt) => opt.optionId === item.correctOptionId),
        `${tpl.templateKey}:${item.itemId} correctOptionId must exist in options`,
      );
      assert.ok(item.explanation.length >= 20);
    }
  }
});

test('AssessmentTemplate and AssessmentAttempt enforce strict: throw and owner scoping fields', () => {
  assert.equal(AssessmentTemplate.schema.options.strict, 'throw');
  assert.equal(AssessmentAttempt.schema.options.strict, 'throw');

  const ownerId = new mongoose.Types.ObjectId();
  const tplId = new mongoose.Types.ObjectId();

  // Unknown field throws strictly
  assert.throws(() => {
    new AssessmentAttempt({
      ownerUserId: ownerId,
      clerkUserId: 'clerk_user_1',
      attemptType: 'skill_self_check',
      templateId: tplId,
      templateKey: 'skill_react_v1',
      targetTitle: 'React Fundamentals',
      idempotencyKey: 'att:123',
      injectedField: 'should-fail',
    });
  }, /not in schema/i);

  // Missing required ownerUserId fails validation
  const missingOwner = new AssessmentAttempt({
    clerkUserId: 'clerk_user_1',
    attemptType: 'skill_self_check',
    templateId: tplId,
    templateKey: 'skill_react_v1',
    targetTitle: 'React Fundamentals',
    idempotencyKey: 'att:124',
  });
  const err = missingOwner.validateSync();
  assert.ok(err?.errors?.ownerUserId);
});

test('Assessment Zod schemas enforce strict payloads and valid targets', () => {
  // Valid skill self-check creation
  const validSkill = createAttemptSchema.parse({
    attemptType: 'skill_self_check',
    targetNodeId: 'fs_react',
  });
  assert.equal(validSkill.targetNodeId, 'FS_REACT');

  // Rejects skill_self_check without nodeId or skillId
  assert.throws(() => {
    createAttemptSchema.parse({ attemptType: 'skill_self_check' });
  });

  // Rejects project_explanation without valid ObjectId targetEvidenceItemId
  assert.throws(() => {
    createAttemptSchema.parse({
      attemptType: 'project_explanation',
      targetEvidenceItemId: 'not-an-object-id',
    });
  });

  // Rejects unknown extra properties
  assert.throws(() => {
    createAttemptSchema.parse({
      attemptType: 'skill_self_check',
      targetNodeId: 'FS_REACT',
      score: 100,
    });
  });

  // Rejects invalid attemptId param
  assert.throws(() => {
    attemptIdParamSchema.parse({ attemptId: 'bad-id' });
  });

  // Accepts valid submit payload and rejects empty responses
  const validSubmit = submitAttemptSchema.parse({
    responses: [{ itemId: 'react_1', selectedOptionId: 'a' }],
  });
  assert.equal(validSubmit.responses.length, 1);
  assert.throws(() => {
    submitAttemptSchema.parse({ responses: [] });
  });

  // Query defaults
  const parsedQuery = listAttemptsQuerySchema.parse({});
  assert.equal(parsedQuery.limit, 20);
});

test('assessment service quota atomically rejects concurrent starts beyond five per hour', async () => {
  const rows = new Map();
  const nowMs = 1_700_500_000_000;
  const atomicBucketModel = {
    findOneAndUpdate(filter, update, options = {}) {
      return {
        async lean() {
          const existing = rows.get(filter.key);
          if (filter.resetAt?.$gt) {
            if (!existing || existing.resetAt <= filter.resetAt.$gt) return null;
            existing.hits += update.$inc?.hits || 0;
            return { ...existing };
          }
          if (options.upsert && !existing) {
            const created = {
              key: filter.key,
              hits: update.$set.hits,
              resetAt: update.$set.resetAt,
              expiresAt: update.$set.expiresAt,
            };
            rows.set(filter.key, created);
            return { ...created };
          }
          if (options.upsert && existing) {
            const duplicate = new Error('Duplicate active quota key');
            duplicate.code = 11000;
            throw duplicate;
          }
          if (existing && update.$inc?.hits) {
            existing.hits += update.$inc.hits;
            return { ...existing };
          }
          return null;
        },
      };
    },
  };

  const results = await Promise.allSettled(
    Array.from({ length: 8 }, () => reserveAssessmentAttemptQuota('assessment-user-1', {
      nowMs,
      storeOptions: {
        isDbReady: () => true,
        model: atomicBucketModel,
      },
    })),
  );
  const accepted = results.filter((result) => result.status === 'fulfilled');
  const rejected = results.filter((result) => result.status === 'rejected');

  assert.equal(accepted.length, 5);
  assert.equal(rejected.length, 3);
  assert.ok(rejected.every((result) => (
    result.reason instanceof AssessmentError
    && result.reason.statusCode === 429
    && result.reason.code === 'ASSESSMENT_RATE_LIMITED'
    && result.reason.details.retryAfterSeconds > 0
  )));
  assert.equal(rows.get('assessment-attempt-service:assessment-user-1').hits, 8);
});

test('resolveTemplateForSkill matches canonical skills, aliases, and falls back deterministically', () => {
  const reactMatch = resolveTemplateForSkill(SEEDED_ASSESSMENT_TEMPLATES, {
    skillId: 'react',
    nodeTitle: 'React Fundamentals',
  });
  assert.equal(reactMatch.templateKey, 'skill_react_v1');

  const mongooseAliasMatch = resolveTemplateForSkill(SEEDED_ASSESSMENT_TEMPLATES, {
    skillId: 'nosql',
    skillName: 'Mongoose Modeling',
  });
  assert.equal(mongooseAliasMatch.templateKey, 'skill_mongodb_databases_v1');

  const fallbackMatch = resolveTemplateForSkill(SEEDED_ASSESSMENT_TEMPLATES, {
    skillId: 'custom_unknown_skill',
    skillName: 'Custom Architecture',
  });
  assert.equal(fallbackMatch.templateKey, 'skill_fullstack_general_v1');
});

test('Phase 9 API routes enforce requireAuth first and rate limiting on POST mutations', () => {
  const routeLayers = apiRouter.stack.filter((layer) => layer.route?.path?.startsWith('/assessments'));
  assert.equal(routeLayers.length, 5, 'Expected all 5 /assessments routes mounted');

  for (const layer of routeLayers) {
    const handlers = layer.route.stack.map((s) => s.name);
    assert.equal(
      handlers[0],
      'requireAuth',
      `Route ${layer.route.path} must execute requireAuth as its first middleware`,
    );
    if (layer.route.methods.post) {
      assert.ok(
        handlers.length >= 3,
        `POST ${layer.route.path} must include rate limiter middleware between requireAuth and handler`,
      );
    }
  }
});

test('NBA Engine prioritizes dismissible Project-Explanation Check for flagged Tier 3 repos and clears on Tier 4 promotion', () => {
  const goal = {
    _id: 'goal_1',
    roleId: 'fullstack_web_dev',
    rolePathVersionId: 'rpv_1',
  };
  const role = { roleId: 'fullstack_web_dev', title: 'Full-Stack Web Developer' };
  const roadmap = { _id: 'rm_1', activeRoadmapVersionId: 'rmv_1' };
  const definition = { _id: 'def_1', graphVersion: 1 };
  const roadmapNodes = [
    {
      nodeId: 'FS_HTML',
      nodeType: 'skill',
      title: 'Semantic HTML & CSS',
      availability: 'available',
      skillId: 'html',
      effortEstimate: { status: 'known', min: 2, max: 4, unit: 'hours' },
    },
    {
      nodeId: 'FS_JS',
      nodeType: 'skill',
      title: 'JavaScript Fundamentals',
      availability: 'available',
      skillId: 'javascript',
      effortEstimate: { status: 'known', min: 4, max: 6, unit: 'hours' },
    },
  ];
  const nodeProgress = [
    { nodeId: 'FS_HTML', state: 'unlocked', blockedBy: [] },
    { nodeId: 'FS_JS', state: 'unlocked', blockedBy: [] },
  ];

  const flaggedEvidence = [
    {
      _id: 'ev_fork_1',
      title: 'Forked Full-Stack App',
      status: 'active',
      artifacts: {
        github: {
          repoUrl: 'https://github.com/someone/forked-app',
          owner: 'someone',
          repo: 'forked-app',
          isFork: true,
          authorMatchedProfile: false,
        },
      },
      verification: { tier: 'system_verified' },
      fastTrack: { applied: true, creditedNodeIds: ['N1', 'N2', 'N3'] },
    },
  ];

  // 1. Flagged Tier 3 repo triggers targeted Project-Explanation Check NBA
  const first = computeNextBestAction({
    goal,
    role,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges: [],
    nodeProgress,
    evidenceItems: flaggedEvidence,
  });

  assert.equal(first.recommendation.actionType, 'assessment_check');
  assert.equal(first.recommendation.workKind, 'assessment');
  assert.equal(first.recommendation.priorityRule, 'assessment_validation');
  assert.equal(first.recommendation.cta.to, '/assessments?evidenceId=ev_fork_1');

  // 2. Dismissing the assessment_check falls back cleanly to a roadmap node
  const dismissed = computeNextBestAction({
    goal,
    role,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges: [],
    nodeProgress,
    evidenceItems: flaggedEvidence,
    previousSnapshot: {
      careerGoalId: goal._id,
      rolePathVersionId: goal.rolePathVersionId,
      recommendationStatus: 'active',
      recommendation: first.recommendation,
      stability: first.stability,
    },
    dismissActionId: first.recommendation.actionId,
  });
  assert.equal(dismissed.recommendation.actionType, 'roadmap_node');

  // 3. Promoting the repo to Tier 4 clears the assessment_check NBA and marks previous as completed
  const promotedEvidence = [
    {
      ...flaggedEvidence[0],
      verification: { tier: 'externally_validated' },
    },
  ];
  const afterPass = computeNextBestAction({
    goal,
    role,
    roadmap,
    definition,
    roadmapNodes,
    roadmapEdges: [],
    nodeProgress,
    evidenceItems: promotedEvidence,
    previousSnapshot: {
      careerGoalId: goal._id,
      rolePathVersionId: goal.rolePathVersionId,
      recommendationStatus: 'active',
      recommendation: first.recommendation,
      stability: first.stability,
    },
  });
  assert.equal(afterPass.recommendation.actionType, 'roadmap_node');
  assert.equal(afterPass.stability.invalidationReason, 'completed');
});

test('PortfolioReadiness counts Tier 4 externally_validated assessments in assessmentVerifiedCount', () => {
  const result = computePortfolioReadiness({
    roleId: 'fullstack_web_dev',
    roleTitle: 'Full-Stack Web Developer',
    roleRequirements: [
      { skillId: 'react', skillName: 'React', requirementType: 'core' },
      { skillId: 'nodejs', skillName: 'Node.js', requirementType: 'core' },
    ],
    evidenceItems: [
      {
        status: 'active',
        evidenceType: 'project_proof',
        linkedSkillIds: ['react', 'nodejs'],
        artifacts: {
          github: { repoUrl: 'https://github.com/dev/app', readmePresent: true },
          liveUrl: 'https://app.vercel.app',
          liveUrlStatusCode: 200,
        },
        verification: { tier: 'externally_validated', status: 'passed', score: 92 },
      },
      {
        status: 'active',
        evidenceType: 'assessment_result',
        linkedSkillIds: ['react'],
        artifacts: {},
        verification: { tier: 'externally_validated', status: 'passed', score: 100 },
      },
    ],
    nodeProgressList: [],
    roadmapNodes: [],
  });

  assert.equal(result.metrics.assessmentVerifiedCount, 2);
  assert.equal(result.metrics.verifiedProjectCount, 1);
  assert.ok(result.overallScore >= 70);
});
