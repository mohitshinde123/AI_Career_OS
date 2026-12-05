/**
 * Phase 10 AI Interview Studio — Deterministic Question Plan & 4-Criterion Rubric Engine.
 *
 * Pure modern JS, 100% deterministic and offline-capable.
 * Evaluates candidate turns strictly against 4 weighted criteria (summing to 100):
 *  - technical_correctness   (30)
 *  - architecture_tradeoffs  (25)
 *  - problem_solving_clarity (20)
 *  - grounded_project_depth  (25)
 *
 * Every criterion attaches a verified verbatim quote extracted from the candidate's
 * submitted answers (verified via verifyVerbatimQuote) and never outputs placement guarantees.
 */

import {
  FORMATIVE_DISCLAIMER,
  extractVerifiedQuoteFromAnswers,
  stripDisallowedGuaranteeLanguage,
  verifyVerbatimQuote,
} from './interview-guardrails.js';

export const INTERVIEW_ENGINE_VERSION = 1;
export const INTERVIEW_PASS_THRESHOLD = 70;
export const MAX_INTERVIEW_SESSIONS_PER_HOUR = 10;

export const RUBRIC_CRITERIA = Object.freeze([
  {
    key: 'technical_correctness',
    label: 'Technical Correctness',
    weight: 30,
    description: 'Accuracy of core concepts, data flows, failure modes, and API/runtime invariants.',
  },
  {
    key: 'architecture_tradeoffs',
    label: 'Architecture & Trade-offs',
    weight: 25,
    description: 'Explicit justification of design choices, alternatives considered, and scaling/security trade-offs.',
  },
  {
    key: 'problem_solving_clarity',
    label: 'Problem-Solving Clarity',
    weight: 20,
    description: 'Structured reasoning, step-by-step debugging or decision framing, and measurable outcomes.',
  },
  {
    key: 'grounded_project_depth',
    label: 'Grounded Project Depth',
    weight: 25,
    description: 'Concrete implementation specifics tied directly to real projects, repositories, or production constraints.',
  },
]);

const TRADEOFF_TOKENS = Object.freeze([
  'trade-off', 'tradeoff', 'instead of', 'versus', 'vs', 'alternative', 'latency',
  'throughput', 'consistency', 'availability', 'bottleneck', 'scale', 'scaling',
  'index', 'cache', 'caching', 'ttl', 'queue', 'idempotent', 'idempotency',
  'transaction', 'atomic', 'fallback', 'rate limit', 'security', 'validation',
  'precision', 'recall', 'cost', 'guardrail', 'confidence', 'accessibility',
  'rpo', 'rto', 'slo', 'blast radius', 'scope', 'prioritization',
]);

const CLARITY_STRUCTURE_TOKENS = Object.freeze([
  'first', 'second', 'then', 'because', 'therefore', 'specifically', 'for example',
  'step', 'measured', 'verified', 'tested', 'reproduce', 'root cause', 'mitigate',
  'before', 'after', 'result', 'edge case', 'handled', 'isolated', 'hypothesis',
  'segment', 'contain', 'iterate', 'quantified',
]);

const PROJECT_GROUNDING_TOKENS = Object.freeze([
  'endpoint', 'route', 'schema', 'model', 'collection', 'database', 'component',
  'middleware', 'service', 'query', 'pipeline', 'repository', 'repo', 'commit',
  'deployed', 'production', 'client', 'server', 'webhook', 'token', 'session',
  'state', 'api', 'http', 'status', 'payload', 'index', 'migration',
  'dataset', 'experiment', 'dashboard', 'notebook', 'eval', 'retrieval', 'embedding',
  'siem', 'playbook', 'threat model', 'iam', 'vpc', 'terraform', 'kubernetes',
  'docker', 'helm', 'prometheus', 'prd', 'roadmap', 'funnel', 'cohort',
  'figma', 'prototype', 'usability', 'wcag', 'contrast', 'design system',
]);

const DOMAIN_INTERVIEW_PROFILES = Object.freeze({
  data_science: {
    key: 'data_science',
    defaultPrimary: 'SQL & Experimentation',
    defaultSecondary: 'Statistical Modeling & Metrics',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, stackLabel, difficultyQualifier, detectedStack }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Rigor & Data Integrity`,
        promptText: `For a ${safeRole} role, how do you validate data grain, prevent leakage or join fan-outs, and structure a trustworthy analysis around ${primarySkill} ${difficultyQualifier}?`,
        contextCue: 'Address grain hygiene, missingness/outliers, and metric definitions explicitly.',
        expectedSignals: [
          'data grain and join/leakage verification',
          'explicit primary and guardrail metric definitions',
          'statistical assumptions or distribution checks',
          'reproducible SQL or Python validation step',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'grain', 'leakage', 'metric', 'guardrail', 'sql', 'cohort', 'distribution', 'validation',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Experimentation & Metric Trade-offs`,
        promptText: `Design an A/B test or evaluation strategy for ${secondarySkill}. How do you balance statistical power, runtime, and guardrail metrics—and what trade-off do you accept between false positives and speed?`,
        contextCue: 'Mention sample size, SRM checks, peeking risks, or precision-recall trade-offs.',
        expectedSignals: [
          'hypothesis and primary plus guardrail metrics',
          'power, sample size, or peeking/SRM awareness',
          'explicit speed versus rigor trade-off',
          'clear decision threshold for shipping or iterating',
        ],
        rubricFocusKeywords: [
          'hypothesis', 'guardrail', 'sample', 'srm', 'peeking', 'precision', 'recall', 'trade-off', 'power', 'segment',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Analytical Proof` : `${safeRole} Case Study Ownership`,
        promptText: projectTitle
          ? `Connect this to "${projectTitle}" (${stackLabel}): walk through the hardest data anomaly, feature choice, or modeling decision you made and how you verified it impacted the recommendation.`
          : `Walk through a concrete analytical or modeling project you built as a ${safeRole}: describe one messy data issue you uncovered and how you validated your final findings.`,
        contextCue: 'Cite specific tables, metrics, baselines, or before/after numbers from your work.',
        expectedSignals: [
          'concrete dataset, pipeline, or dashboard described',
          'real anomaly or modeling constraint handled',
          'baseline comparison or quantitative verification',
          'stakeholder recommendation and measurable impact',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'dataset', 'sql', 'pipeline', 'baseline', 'dashboard', 'cohort', 'validated', 'metric',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} Metric-Drop Root Cause Diagnosis`,
        promptText: `A core conversion or retention metric suddenly drops 14% week-over-week. Step by step, how do you rule out tracking bugs, check for mix-shift (Simpson’s paradox), and isolate the root cause for stakeholders?`,
        contextCue: 'Follow a structured diagnostic order: instrumentation -> segmentation -> external/release changes -> action.',
        expectedSignals: [
          'telemetry and pipeline freshness check first',
          'segmentation across platform, cohort, and traffic mix',
          'awareness of mix-shift or Simpson’s paradox',
          'concise stakeholder readout with verified next steps',
        ],
        rubricFocusKeywords: [
          'telemetry', 'freshness', 'segment', 'cohort', 'mix', 'simpson', 'root cause', 'isolate', 'verify', 'first',
        ],
      },
    ],
  },
  ai_ml: {
    key: 'ai_ml',
    defaultPrimary: 'RAG & LLM Evaluation',
    defaultSecondary: 'Model Serving & MLOps',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, stackLabel, difficultyQualifier, detectedStack }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Architecture & Grounding`,
        promptText: `For an ${safeRole} role, how do you engineer a reliable pipeline centered on ${primarySkill} ${difficultyQualifier}? Explain how you prevent data leakage or ungrounded hallucinations.`,
        contextCue: 'Detail retrieval/preprocessing contracts, deterministic validation, and safety boundaries.',
        expectedSignals: [
          'leakage prevention or citation grounding mechanics',
          'structured schema validation and fallback path',
          'prompt-injection or model failure-mode awareness',
          'reproducible dataset or eval versioning',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'retrieval', 'grounding', 'eval', 'leakage', 'schema', 'fallback', 'guardrail', 'embedding',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Quality, Latency & Cost Trade-offs`,
        promptText: `How do you design ${secondarySkill} to balance answer accuracy/recall against p95 latency and inference cost? Compare at least two architectures (for example RAG vs fine-tuning, or hybrid search + reranking) and justify your trade-off.`,
        contextCue: 'Discuss offline eval benchmarks, caching/batching, and degradation paths.',
        expectedSignals: [
          'comparison of two concrete ML or LLM approaches',
          'explicit accuracy versus latency and cost trade-off',
          'caching, batching, or retrieval optimization',
          'evaluation criteria guiding the architectural choice',
        ],
        rubricFocusKeywords: [
          'trade-off', 'latency', 'cost', 'rag', 'fine-tuning', 'hybrid', 'rerank', 'cache', 'batch', 'eval',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} ML/AI System Ownership` : `${safeRole} Evaluated System Proof`,
        promptText: projectTitle
          ? `Walk through "${projectTitle}" (${stackLabel}): describe your exact dataset/retrieval pipeline, how you built your evaluation harness, and one concrete failure slice you fixed.`
          : `Walk through an AI or ML system you built: explain your training or RAG pipeline, the golden evaluation metrics you tracked, and a specific failure mode you resolved.`,
        contextCue: 'Cite real metrics, chunking/model hyperparameters, or error slices you measured.',
        expectedSignals: [
          'concrete model, training, or RAG pipeline built',
          'quantitative offline or online evaluation metric',
          'specific error slice or hallucination diagnosed',
          'verifiable engineering change that improved results',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'pipeline', 'eval', 'dataset', 'model', 'pytorch', 'embedding', 'recall', 'latency',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} Production Drift & Guardrail Debugging`,
        promptText: `After a model or prompt update, production quality degrades silently and upstream provider calls intermittently time out. Step by step, how do you detect the regression, protect users with fallbacks, and prevent unverified changes from shipping again?`,
        contextCue: 'Cover telemetry, golden-set regression gating, circuit breakers, and rollback.',
        expectedSignals: [
          'structured triage using latency, error, and quality telemetry',
          'graceful fallback or rollback path',
          'root cause isolation across data, retrieval, or model version',
          'CI golden-dataset eval gate to prevent regressions',
        ],
        rubricFocusKeywords: [
          'drift', 'eval', 'golden', 'fallback', 'timeout', 'rollback', 'isolate', 'root cause', 'guardrail', 'monitor',
        ],
      },
    ],
  },
  cybersecurity: {
    key: 'cybersecurity',
    defaultPrimary: 'OWASP AppSec & Threat Modeling',
    defaultSecondary: 'SIEM Triage & Incident Response',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, stackLabel, difficultyQualifier, detectedStack }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Threat Analysis & Defense`,
        promptText: `As a ${safeRole}, walk through how you identify and eliminate critical vulnerabilities related to ${primarySkill} ${difficultyQualifier}. Which trust boundaries and defensive controls are non-negotiable?`,
        contextCue: 'Address least privilege, server-side authorization, input/URL validation, and blast-radius limits.',
        expectedSignals: [
          'explicit trust boundary and attack vector named',
          'concrete mitigation such as parameterization, owner scoping, or SSRF blocking',
          'least-privilege identity and secret hygiene',
          'verification or regression test confirming remediation',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'owasp', 'idor', 'ssrf', 'iam', 'least privilege', 'validation', 'threat model', 'boundary',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Risk Prioritization & Security Trade-offs`,
        promptText: `How do you prioritize competing vulnerabilities or detection rules in ${secondarySkill} when engineering capacity is limited? Explain how you balance CVSS severity, exposure, false-positive alert fatigue, and developer friction.`,
        contextCue: 'Compare risk factors (internet exposure, exploitability, asset criticality) and signal-to-noise trade-offs.',
        expectedSignals: [
          'risk-based ranking beyond raw CVSS score',
          'explicit trade-off between detection coverage and alert fatigue',
          'compensating control or phased remediation option',
          'measurable SLA or blast-radius reduction',
        ],
        rubricFocusKeywords: [
          'trade-off', 'cvss', 'exposure', 'exploit', 'blast radius', 'false positive', 'siem', 'priority', 'mitigate', 'risk',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Security Posture Ownership` : `${safeRole} Practical Investigation Proof`,
        promptText: projectTitle
          ? `Connect this to "${projectTitle}" (${stackLabel}): walk through a threat model, detection rule, or security hardening fix you authored and how you verified it resisted abuse.`
          : `Describe a hands-on security audit, threat model, or log-triage playbook you built: what attack path did you uncover, what concrete fix or detection did you implement, and how did you test it?`,
        contextCue: 'Cite specific logs, ATT&CK tactics, IAM policies, or OWASP fixes from your work.',
        expectedSignals: [
          'concrete security artifact, script, or audit described',
          'specific attack path or misconfiguration identified',
          'actionable remediation or detection rule built',
          'evidence verifying the control works',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'siem', 'playbook', 'threat model', 'iam', 'audit', 'log', 'owasp', 'verified',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${secondarySkill} Live Incident Containment`,
        promptText: `A SIEM alert flags brute-force auth failures followed by a successful privileged login and unusual outbound traffic from a production host. Step by step, how do you triage, contain without destroying forensic evidence, eradicate, and harden post-incident?`,
        contextCue: 'Follow NIST IR stages: triage -> contain & preserve logs -> eradicate -> recover -> postmortem.',
        expectedSignals: [
          'rapid containment and credential/session revocation',
          'forensic log and evidence preservation before wiping',
          'blast-radius and persistence eradication check',
          'post-incident systemic hardening and detection update',
        ],
        rubricFocusKeywords: [
          'contain', 'revoke', 'preserve', 'logs', 'forensic', 'eradicate', 'root cause', 'postmortem', 'first', 'isolate',
        ],
      },
    ],
  },
  cloud: {
    key: 'cloud',
    defaultPrimary: 'VPC Networking & IAM',
    defaultSecondary: 'Terraform IaC & High Availability',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, stackLabel, difficultyQualifier, detectedStack }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Isolation & Cloud Security`,
        promptText: `For a ${safeRole} role, design a secure cloud foundation focused on ${primarySkill} ${difficultyQualifier}. How do you isolate public ingress from private workloads and enforce least-privilege IAM?`,
        contextCue: 'Detail VPC subnet segmentation, security groups, OIDC/IAM roles, and encryption boundaries.',
        expectedSignals: [
          'public vs private subnet and ingress isolation',
          'least-privilege IAM and short-lived credentials',
          'encryption at rest and in transit with KMS/TLS',
          'explicit blast-radius and environment separation',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'vpc', 'subnet', 'iam', 'oidc', 'kms', 'private', 'security', 'terraform',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Resilience vs FinOps Trade-offs`,
        promptText: `Compare active-active multi-region/multi-AZ failover against warm-standby or backup-restore for ${secondarySkill}. How do you align RPO/RTO targets with cloud cost (FinOps) and operational complexity?`,
        contextCue: 'Quantify RPO, RTO, failover automation, and cost-tagging/budget guardrails.',
        expectedSignals: [
          'clear distinction between RPO and RTO',
          'comparison of two concrete HA/DR architectures',
          'explicit resilience versus FinOps cost trade-off',
          'backup verification or failover testing plan',
        ],
        rubricFocusKeywords: [
          'trade-off', 'rpo', 'rto', 'multi-az', 'failover', 'cost', 'finops', 'backup', 'availability', 'alternative',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Cloud IaC Ownership` : `${safeRole} Infrastructure Proof`,
        promptText: projectTitle
          ? `Connect this to "${projectTitle}" (${stackLabel}): walk through your Terraform/IaC module boundaries, remote state locking, and one infrastructure outage or drift issue you resolved.`
          : `Walk through a cloud infrastructure stack you built: explain how you structured Terraform modules, state locking, IAM boundaries, and monitoring alarms.`,
        contextCue: 'Cite concrete modules, VPC tiers, IAM scopes, or cost/reliability metrics.',
        expectedSignals: [
          'modular IaC structure and remote state locking',
          'concrete networking, storage, or compute resources built',
          'drift detection or CI plan review process',
          'monitoring or cost-governance verification',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'terraform', 'state', 'vpc', 'iam', 'module', 'backup', 'alarm', 'tag',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} Cloud Connectivity & Drift Incident`,
        promptText: `After a Terraform apply, private application instances can no longer reach an external API and database failover alarms fire. Step by step, how do you diagnose route tables/NAT/security groups, recover service safely, and stop state drift?`,
        contextCue: 'Trace network path systematically (SG -> NACL -> route table -> NAT/DNS) and state reconciliation.',
        expectedSignals: [
          'systematic layer-by-layer cloud network triage',
          'safe rollback or targeted IaC remediation without manual snowflaking',
          'remote state lock and drift verification',
          'preventive CI plan/policy check added afterward',
        ],
        rubricFocusKeywords: [
          'route', 'nat', 'security group', 'dns', 'terraform', 'drift', 'rollback', 'isolate', 'root cause', 'verify',
        ],
      },
    ],
  },
  devops: {
    key: 'devops',
    defaultPrimary: 'CI/CD & Kubernetes Orchestration',
    defaultSecondary: 'Observability & Progressive Delivery',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, stackLabel, difficultyQualifier, detectedStack }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Release Safety & Containers`,
        promptText: `As a ${safeRole}, how do you architect a zero-downtime delivery pipeline and container runtime around ${primarySkill} ${difficultyQualifier}? Explain the exact probes, security gates, and rollback guarantees.`,
        contextCue: 'Address readiness vs liveness probes, non-root multi-stage images, and CI build/security gates.',
        expectedSignals: [
          'readiness vs liveness probe semantics and resource limits',
          'multi-stage non-root container and supply-chain security gates',
          'deterministic CI testing and artifact immutability',
          'fast automated rollback mechanism',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'docker', 'kubernetes', 'readiness', 'liveness', 'ci', 'rollback', 'non-root', 'pipeline',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Deployment & Alerting Trade-offs`,
        promptText: `Compare canary vs blue-green deployments and SLO burn-rate alerting vs static CPU alerts for ${secondarySkill}. What trade-offs do you make between release velocity, infrastructure overhead, and on-call signal quality?`,
        contextCue: 'Reference DORA metrics, blast-radius control, and error budgets.',
        expectedSignals: [
          'comparison of canary vs blue-green rollout trade-offs',
          'SLO error-budget burn alerting vs noisy resource thresholds',
          'explicit velocity versus safety/cost balance',
          'automated abort or rollback criteria',
        ],
        rubricFocusKeywords: [
          'trade-off', 'canary', 'blue-green', 'slo', 'error budget', 'burn', 'rollback', 'dora', 'prometheus', 'blast radius',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Delivery Platform Proof` : `${safeRole} Automation Ownership`,
        promptText: projectTitle
          ? `Connect this to "${projectTitle}" (${stackLabel}): walk through your CI/CD stages, container/Kubernetes setup, and one concrete reliability or build-speed bottleneck you eliminated.`
          : `Walk through a delivery pipeline or Kubernetes platform you automated: describe the exact CI checks, container hardening, observability dashboards, and a production failure you resolved.`,
        contextCue: 'Cite specific workflows, manifests, probe settings, or lead-time/MTTR improvements.',
        expectedSignals: [
          'concrete CI/CD workflow and container/K8s config built',
          'security scanning or test gate enforced',
          'observability metrics or traces instrumented',
          'measurable improvement in reliability or deployment speed',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'docker', 'kubernetes', 'helm', 'pipeline', 'prometheus', 'metrics', 'rollback', 'slo',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} CrashLoop & OOMKilled Incident Triage`,
        promptText: `Ten minutes after a production rollout, Kubernetes pods enter CrashLoopBackOff with OOMKilled (Exit Code 137) and 5xx errors spike. Step by step, how do you stabilize users first, isolate the root cause, and run a blameless postmortem?`,
        contextCue: 'Structure as: stabilize/rollback -> inspect events/logs/metrics -> root cause -> systemic guardrail.',
        expectedSignals: [
          'immediate traffic stabilization or rollback to protect SLO',
          'pod event, exit-code 137, and memory/heap inspection',
          'root cause fix across code leak or resource limits',
          'blameless postmortem producing automated CI/load guardrails',
        ],
        rubricFocusKeywords: [
          'rollback', 'oomkilled', '137', 'memory', 'logs', 'isolate', 'root cause', 'postmortem', 'blameless', 'guardrail',
        ],
      },
    ],
  },
  product: {
    key: 'product',
    defaultPrimary: 'Product Discovery & Prioritization',
    defaultSecondary: 'Metrics, PRDs & Launch Execution',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, difficultyQualifier }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Problem Framing & Evidence`,
        promptText: `As a ${safeRole}, walk through how you run unbiased discovery and frame a crisp PRD for a new initiative centered on ${primarySkill} ${difficultyQualifier}. What must be true before committing engineering time?`,
        contextCue: 'Cover past-behavior user evidence, target ICP, explicit non-goals, edge cases, and success metrics.',
        expectedSignals: [
          'unbiased past-behavior user discovery evidence',
          'clear problem statement, target ICP, and explicit non-goals',
          'primary plus guardrail success metrics defined',
          'engineering and design edge-case alignment',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'discovery', 'prd', 'non-goal', 'metric', 'guardrail', 'icp', 'hypothesis', 'scope',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Roadmap Prioritization Trade-offs`,
        promptText: `Engineering has capacity for only one initiative this quarter: a high-confidence activation fix, a major enterprise stakeholder request, or paying down core reliability tech debt. How do you prioritize using ${secondarySkill} and align stakeholders who lose out?`,
        contextCue: 'State explicit impact/confidence/effort criteria, opportunity cost, and transparent communication.',
        expectedSignals: [
          'explicit prioritization framework and assumptions',
          'trade-off between short-term revenue, activation, and reliability',
          'de-risking or phased MVP option considered',
          'transparent stakeholder alignment narrative',
        ],
        rubricFocusKeywords: [
          'trade-off', 'prioritization', 'rice', 'confidence', 'impact', 'effort', 'stakeholder', 'scope', 'guardrail', 'alternative',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Product Ownership` : `${safeRole} Product Case Proof`,
        promptText: projectTitle
          ? `Walk through "${projectTitle}": describe the user pain you validated, the hardest scope cut you made in the PRD, and the measurable metric outcome (or learning) after launch.`
          : `Walk through a product spec or feature launch you owned end-to-end: explain the research insight that changed your original plan, the trade-off you negotiated with engineering/design, and the post-launch metrics.`,
        contextCue: 'Anchor on specific funnel numbers, scope cuts, and real cross-functional decisions.',
        expectedSignals: [
          'specific user insight that shaped scope',
          'concrete PRD trade-off or scope cut made',
          'cross-functional execution with design and engineering',
          'quantified outcome or post-launch retrospective learning',
        ],
        rubricFocusKeywords: [
          'prd', 'funnel', 'cohort', 'retention', 'activation', 'scope', 'roadmap', 'launch', 'measured', 'experiment',
        ],
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${secondarySkill} Post-Launch Metric Regression`,
        promptText: `A new onboarding flow boosts Day-1 signups by +11%, but Day-14 retention drops -8% and support tickets double. Step by step, how do you diagnose what broke, decide whether to roll back or iterate, and communicate the call?`,
        contextCue: 'Verify telemetry, segment by cohort/step, evaluate guardrail breach, and outline concrete next bets.',
        expectedSignals: [
          'telemetry and cohort segmentation check',
          'explicit recognition of guardrail metric breach',
          'clear rollback vs targeted iteration decision logic',
          'structured communication to leadership and engineering',
        ],
        rubricFocusKeywords: [
          'guardrail', 'retention', 'cohort', 'segment', 'rollback', 'telemetry', 'root cause', 'first', 'decision', 'verify',
        ],
      },
    ],
  },
  design: {
    key: 'design',
    defaultPrimary: 'User Research & Information Architecture',
    defaultSecondary: 'Design Systems & WCAG Accessibility',
    buildTechnicalTurns: ({ safeRole, primarySkill, secondarySkill, projectTitle, difficultyQualifier }) => [
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Interaction & Accessibility Rigor`,
        promptText: `As a ${safeRole}, walk through how you design an accessible, scannable multi-step user flow focused on ${primarySkill} ${difficultyQualifier}. How do you cover edge states and WCAG 2.2 AA standards?`,
        contextCue: 'Address contrast (>= 4.5:1), non-color state cues, keyboard order, touch targets, and empty/error states.',
        expectedSignals: [
          'clear information architecture and visual hierarchy',
          'WCAG 2.2 AA contrast, keyboard focus, and non-color cues',
          'complete edge states (empty, loading, validation error)',
          'responsive desktop-to-mobile ergonomics',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'wcag', 'accessibility', 'contrast', 'hierarchy', 'empty state', 'keyboard', 'mobile', 'usability',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} System Flexibility vs Consistency`,
        promptText: `A product team asks for a one-off custom layout that breaks existing components in your ${secondarySkill}. How do you evaluate whether to reuse existing tokens/primitives, extend the design system, or allow a scoped exception?`,
        contextCue: 'Discuss semantic design tokens, maintenance cost, engineering handoff, and user-tested evidence.',
        expectedSignals: [
          'clear criteria for reusing vs extending system components',
          'semantic design token and light/dark consistency awareness',
          'explicit speed versus long-term maintenance trade-off',
          'usability evidence guiding the final decision',
        ],
        rubricFocusKeywords: [
          'trade-off', 'design system', 'token', 'consistency', 'component', 'figma', 'usability', 'engineering', 'alternative', 'accessibility',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} UX Case Study Defense` : `${safeRole} Portfolio Critique Proof`,
        promptText: projectTitle
          ? `Walk through "${projectTitle}": share the research finding that surprised you most, an early wireframe or layout you rejected, and how usability testing changed the shipped design.`
          : `Walk through a flagship UX case study you designed: explain the user problem, an alternative flow you rejected, what failed during usability testing, and how your iteration improved task completion.`,
        contextCue: 'Emphasize why decisions changed based on observed user behavior—not just final screens.',
        expectedSignals: [
          'concrete user research or usability test observation',
          'rejected alternative design with rationale',
          'specific iteration made after testing',
          'developer handoff or measurable UX impact',
        ],
        rubricFocusKeywords: [
          'usability', 'research', 'prototype', 'figma', 'iterate', 'task', 'hierarchy', 'accessibility', 'handoff', 'measured',
        ],
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} Usability Friction & Conversion Drop`,
        promptText: `Analytics show 40% of mobile users abandon a core checkout or onboarding form on Step 2, and engineering flags cramped inputs. Step by step, how do you audit the experience, run fast usability validation, and deliver a fixed spec?`,
        contextCue: 'Combine heuristic/WCAG audit, unbiased task testing, responsive simplification, and dev QA.',
        expectedSignals: [
          'structured heuristic, mobile-ergonomics, and accessibility audit',
          'unbiased task-based usability testing plan',
          'concrete interaction/microcopy simplification',
          'clear token/redline handoff and post-ship metric verification',
        ],
        rubricFocusKeywords: [
          'audit', 'usability', 'mobile', 'wcag', 'touch', 'microcopy', 'prototype', 'test', 'handoff', 'verify',
        ],
      },
    ],
  },
});

export function resolveDomainInterviewProfile(roleId = '', roleTitle = '') {
  const haystack = `${roleId} ${roleTitle}`.toLowerCase();
  if (/(data-scientist|data-analyst|data scientist|data analyst|analytics|bi analyst)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.data_science;
  }
  if (/(ai-ml|machine-learning|artificial-intelligence|ai \/ ml|ml engineer|llm)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.ai_ml;
  }
  if (/(cybersecurity|security-analyst|soc analyst|infosec|appsec)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.cybersecurity;
  }
  if (/(cloud-engineer|cloud infrastructure|cloud architect|aws)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.cloud;
  }
  if (/(devops|sre|site reliability|platform engineer|kubernetes)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.devops;
  }
  if (/(product-manager|product manager|product owner|apm)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.product;
  }
  if (/(ui-ux|ux designer|ui designer|product designer|interaction designer)/.test(haystack)) {
    return DOMAIN_INTERVIEW_PROFILES.design;
  }
  return null;
}

function normalizeText(value) {
  return String(value || '').trim();
}

function uniqueStrings(list, maxItems = 12) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function clampScore(value) {
  const num = Math.round(Number(value) || 0);
  return Math.max(0, Math.min(100, num));
}

export function deriveReadinessBand(overallScore) {
  const score = clampScore(overallScore);
  if (score >= 85) return 'strong_signal';
  if (score >= INTERVIEW_PASS_THRESHOLD) return 'interview_ready';
  if (score >= 50) return 'developing';
  return 'needs_foundation';
}

/**
 * Generates a 3–6 turn deterministic interview plan grounded in the candidate's
 * active role, missing/focus skills, and optional verified GitHub project evidence.
 */
export function generateDeterministicInterviewPlan({
  sessionType = 'technical',
  difficulty = 'intermediate',
  roleTitle = 'Full-Stack Developer',
  roleId = 'full-stack-developer',
  projectContext = null,
  focusSkills = [],
  missingSkills = [],
  focusNodeTitle = '',
  totalTurns = 4,
} = {}) {
  const count = Math.max(3, Math.min(6, Number(totalTurns) || 4));
  const safeRole = normalizeText(roleTitle) || 'Full-Stack Developer';
  const domainProfile = resolveDomainInterviewProfile(roleId, safeRole);
  const primarySkill = normalizeText(
    focusSkills[0] || missingSkills[0] || focusNodeTitle || domainProfile?.defaultPrimary || 'API Architecture',
  );
  const secondarySkill = normalizeText(
    focusSkills[1] || missingSkills[1] || domainProfile?.defaultSecondary || 'Data Modeling & Persistence',
  );
  const projectTitle = normalizeText(projectContext?.projectTitle || '');
  const detectedStack = uniqueStrings([
    ...(projectContext?.detectedLanguages || []),
    ...(projectContext?.detectedDependencies || []),
  ], 5);
  const stackLabel = detectedStack.length > 0 ? detectedStack.join(', ') : `${primarySkill} and ${secondarySkill}`;
  const difficultyQualifier = difficulty === 'senior'
    ? 'under production scale, failure recovery, and strict multi-tenant security constraints'
    : difficulty === 'foundational'
      ? 'clearly explaining the core workflow lifecycle, data flow, and basic edge cases'
      : 'covering concrete architecture choices, trade-offs, and validation boundaries';

  const templates = [];

  if (sessionType === 'project_defense' && projectTitle) {
    templates.push(
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: `${projectTitle} Architecture & Ownership`,
        promptText: `Walk me through the end-to-end architecture of "${projectTitle}" (${stackLabel}). Which exact modules, schemas, or API boundaries did you personally design, and how does data flow from the user action to persistence ${difficultyQualifier}?`,
        contextCue: `Grounded in your verified project "${projectTitle}". Reference specific files, endpoints, or data models you built.`,
        expectedSignals: [
          'end-to-end request and data flow',
          'concrete modules or endpoints authored by the candidate',
          'persistence and state boundary explanation',
          'input validation or error handling path',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'endpoint', 'schema', 'state', 'flow', 'validation', 'database', 'component',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${projectTitle} Design Trade-offs`,
        promptText: `In "${projectTitle}", what was the hardest architectural trade-off you had to make (for example around schema design, caching, auth scoping, or state synchronization)? What alternative did you reject and why?`,
        contextCue: `Explain both the chosen approach and the rejected alternative, including what would break at 10x traffic.`,
        expectedSignals: [
          'explicit architectural trade-off named',
          'rejected alternative with rationale',
          'bottleneck or scaling implication',
          'mitigation or future evolution path',
        ],
        rubricFocusKeywords: [
          'trade-off', 'tradeoff', 'alternative', 'instead', 'latency', 'scale',
          'consistency', 'index', 'cache', 'security', 'bottleneck',
        ],
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${projectTitle} Production Debugging`,
        promptText: `Imagine a user reports intermittent 500 errors or stale data in "${projectTitle}" right after a deployment. Step by step, how do you reproduce, isolate the root cause across frontend/API/database, and verify the fix without regressing other users?`,
        contextCue: `Structure your response step by step: reproduce -> isolate -> fix -> verify.`,
        expectedSignals: [
          'reproduction and telemetry/log inspection',
          'root cause isolation across layers',
          'idempotent or safe remediation step',
          'automated test or regression verification',
        ],
        rubricFocusKeywords: [
          'reproduce', 'logs', 'isolate', 'root cause', 'test', 'verify',
          'rollback', 'edge case', 'status', 'monitoring',
        ],
      },
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Security & Reliability`,
        promptText: `How does "${projectTitle}" enforce tenant/user isolation and prevent invalid or unauthorized writes around ${primarySkill}? Walk through the exact authentication, authorization, and schema checks that protect user data.`,
        contextCue: `Focus on server-side ownership checks, input validation, and failure status codes.`,
        expectedSignals: [
          'server-side authentication and ownership scoping',
          'strict input/schema validation',
          'explicit error status handling (400/401/403/404)',
          'defense against cross-user data leakage (IDOR)',
        ],
        rubricFocusKeywords: [
          'auth', 'owner', 'scope', 'validation', 'schema', '401', '403', '404',
          'idor', 'sanitize', 'rate limit', 'token',
        ],
      },
    );
  } else if (sessionType === 'behavioral_system') {
    templates.push(
      {
        turnKind: 'core_question',
        competencyArea: 'problem_solving_clarity',
        targetConcept: 'Ambiguous Engineering Problem Framing',
        promptText: `As a ${safeRole}, describe a real situation where requirements were ambiguous or shifting around ${primarySkill}. How did you break the ambiguity down, align stakeholders, and deliver a verifiable milestone?`,
        contextCue: `Use concrete Situation -> Constraint -> Decision -> Measurable Outcome framing.`,
        expectedSignals: [
          'clear problem framing and constraints',
          'explicit decision-making process',
          'trade-off communication with peers or stakeholders',
          'verifiable engineering outcome or lesson learned',
        ],
        rubricFocusKeywords: [
          'first', 'constraint', 'decision', 'trade-off', 'because', 'verified',
          'outcome', 'milestone', 'scope', 'tested',
        ],
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `System Design Trade-offs for ${safeRole}`,
        promptText: `Design a reliable workflow for ${safeRole} involving ${primarySkill} and ${secondarySkill} ${difficultyQualifier}. What are your primary components, data boundaries, and explicit trade-offs?`,
        contextCue: `Compare at least two design options and explain why your choice fits the constraints.`,
        expectedSignals: [
          'component and data boundary clarity',
          'explicit trade-off comparison',
          'failure mode and retry/idempotency handling',
          'observability or scaling consideration',
        ],
        rubricFocusKeywords: [
          'architecture', 'trade-off', 'alternative', 'queue', 'cache', 'index',
          'idempotency', 'latency', 'consistency', 'fallback',
        ],
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Execution Deep Dive` : `${primarySkill} Implementation Proof`,
        promptText: projectTitle
          ? `Point to a specific technical mistake or bottleneck you uncovered while building "${projectTitle}". What evidence revealed it, and what concrete code or schema change resolved it?`
          : `Describe a specific technical mistake or bottleneck you uncovered in a real project using ${primarySkill}. What concrete code or data-model change fixed it, and how did you confirm the improvement?`,
        contextCue: `Anchor on concrete technical details—avoid generic textbook summaries.`,
        expectedSignals: [
          'specific real bug or bottleneck identified',
          'concrete code or schema change',
          'before-and-after verification',
          'preventive guardrail added afterward',
        ],
        rubricFocusKeywords: [
          'bottleneck', 'schema', 'query', 'endpoint', 'component', 'before',
          'after', 'measured', 'fix', 'test',
        ],
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'technical_correctness',
        targetConcept: `${secondarySkill} Incident Response`,
        promptText: `A high-traffic feature relying on ${secondarySkill} begins timing out and returning partial writes. Walk through how you protect data integrity, communicate impact, and design a permanent fix.`,
        contextCue: `Address data integrity, idempotency, and safe recovery first.`,
        expectedSignals: [
          'data integrity and atomic/transactional protection',
          'timeout and retry safety',
          'clear triage and mitigation order',
          'permanent structural fix',
        ],
        rubricFocusKeywords: [
          'transaction', 'atomic', 'timeout', 'retry', 'idempotent', 'rollback',
          'integrity', 'isolate', 'root cause', 'monitoring',
        ],
      },
    );
  } else if (domainProfile) {
    templates.push(
      ...domainProfile.buildTechnicalTurns({
        safeRole,
        primarySkill,
        secondarySkill,
        projectTitle,
        stackLabel,
        difficultyQualifier,
        detectedStack,
      }),
    );
  } else {
    // Default: 'technical' (Software Engineering / Full-Stack / Backend / Frontend)
    templates.push(
      {
        turnKind: 'core_question',
        competencyArea: 'technical_correctness',
        targetConcept: `${primarySkill} Core Mechanics`,
        promptText: `For a ${safeRole} role, explain how you design and validate a production-ready feature centered on ${primarySkill} ${difficultyQualifier}. What invariants must never break?`,
        contextCue: `Be specific about contracts, edge cases, and failure handling.`,
        expectedSignals: [
          'accurate core mechanism for the target skill',
          'explicit invariants and edge-case handling',
          'validation and contract boundaries',
          'failure mode awareness',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...primarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'validation', 'invariant', 'edge case', 'error', 'schema', 'contract', 'state',
        ], 12),
      },
      {
        turnKind: 'tradeoff_followup',
        competencyArea: 'architecture_tradeoffs',
        targetConcept: `${secondarySkill} Scaling & Trade-offs`,
        promptText: `How would you architect ${secondarySkill} so it remains fast and consistent under concurrent writes and bursty reads? Compare at least two approaches and explain the exact trade-off you would accept.`,
        contextCue: `Mention indexing, caching, transactions, or rate-limiting trade-offs where relevant.`,
        expectedSignals: [
          'concurrency or consistency mechanism',
          'comparison of two concrete approaches',
          'explicit trade-off rationale',
          'performance or bottleneck awareness',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...secondarySkill.toLowerCase().split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2),
          'trade-off', 'index', 'cache', 'ttl', 'atomic', 'transaction', 'concurrency', 'latency',
        ], 12),
      },
      {
        turnKind: 'project_probe',
        competencyArea: 'grounded_project_depth',
        targetConcept: projectTitle ? `${projectTitle} Technical Proof` : `${safeRole} Practical Implementation`,
        promptText: projectTitle
          ? `Connect this directly to your project "${projectTitle}" (${stackLabel}): walk through one complex endpoint, state transition, or data model you built and explain how you tested its failure paths.`
          : `Walk through a concrete project you built for ${safeRole}: describe one non-trivial endpoint, state transition, or schema you authored and how you tested its edge cases.`,
        contextCue: `Cite concrete file/module responsibilities, API shapes, or tests from your own work.`,
        expectedSignals: [
          'concrete project module or endpoint described',
          'data/state transition mechanics',
          'failure path or edge-case testing',
          'real implementation ownership',
        ],
        rubricFocusKeywords: uniqueStrings([
          ...detectedStack.map((s) => s.toLowerCase()),
          'endpoint', 'model', 'schema', 'service', 'component', 'test', 'edge case', 'state',
        ], 12),
      },
      {
        turnKind: 'debugging_scenario',
        competencyArea: 'problem_solving_clarity',
        targetConcept: `${primarySkill} Debugging & Security Hardening`,
        promptText: `Suppose a critical API flow touching ${primarySkill} starts leaking another user's records or failing intermittently in staging. Step by step, how do you diagnose the bug, close the security gap, and prove it cannot regress?`,
        contextCue: `Detail reproduction, owner-scoped query verification, and regression testing.`,
        expectedSignals: [
          'step-by-step triage and reproduction',
          'owner/tenant scoping check on queries',
          'strict validation and error handling',
          'automated 2-user isolation regression test',
        ],
        rubricFocusKeywords: [
          'reproduce', 'isolate', 'owner', 'scope', 'query', 'idor', 'auth',
          'test', 'regression', 'validation', '403', '404',
        ],
      },
    );
  }

  // Extra turns when user asks for 5 or 6 turns
  const extraTurns = [
    {
      turnKind: 'tradeoff_followup',
      competencyArea: 'architecture_tradeoffs',
      targetConcept: 'Observability, Rate Limiting & Resilience',
      promptText: `How would you add distributed rate limiting, idempotency, and graceful degradation to a ${safeRole} backend when an external API or database becomes slow?`,
      contextCue: `Discuss multi-instance safety, TTL/window boundaries, and fallback behavior.`,
      expectedSignals: [
        'distributed rate limit store across instances',
        'idempotency key enforcement',
        'timeout and graceful degradation path',
        'failure isolation without crashing core flows',
      ],
      rubricFocusKeywords: [
        'rate limit', 'distributed', 'idempotency', 'ttl', 'timeout',
        'fallback', 'degrade', 'retry', 'circuit', 'cache',
      ],
    },
    {
      turnKind: 'core_question',
      competencyArea: 'grounded_project_depth',
      targetConcept: 'Testing Strategy & Production Readiness',
      promptText: `Before shipping a major change for ${safeRole} (${roleId}), what exact mix of unit, integration, and end-to-end checks do you run, and which failure classes does each layer catch?`,
      contextCue: `Explain why deterministic/hermetic tests matter alongside end-to-end checks.`,
      expectedSignals: [
        'distinction between unit, integration, and e2e tests',
        'deterministic/hermetic test isolation',
        'contract or security boundary assertions',
        'CI/build verification before release',
      ],
      rubricFocusKeywords: [
        'unit', 'integration', 'e2e', 'hermetic', 'deterministic', 'contract',
        'regression', 'isolation', 'schema', 'coverage',
      ],
    },
  ];

  const combined = [...templates, ...extraTurns].slice(0, count);
  return combined.map((turn, idx) => ({
    turnIndex: idx,
    turnKind: turn.turnKind,
    competencyArea: turn.competencyArea,
    targetConcept: turn.targetConcept,
    promptText: turn.promptText,
    contextCue: turn.contextCue,
    expectedSignals: turn.expectedSignals,
    rubricFocusKeywords: turn.rubricFocusKeywords,
  }));
}

function countMatchedTokens(lowerText, tokens) {
  let hits = 0;
  for (const token of tokens) {
    if (lowerText.includes(token)) {
      hits += 1;
    }
  }
  return hits;
}

/**
 * Evaluates a single candidate answer deterministically against the turn's rubric signals
 * and all 4 rubric criteria, attaching a verified verbatim quote from the candidate's answer.
 */
export function evaluateTurnDeterministically(turn, rawAnswer, groundedContext = {}) {
  const answer = normalizeText(rawAnswer);
  const lower = answer.toLowerCase();
  const words = answer.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  const keywords = uniqueStrings([
    ...(turn.rubricFocusKeywords || []),
    ...(groundedContext.detectedLanguages || []).map((s) => s.toLowerCase()),
    ...(groundedContext.detectedDependencies || []).map((s) => s.toLowerCase()),
  ], 18);

  const expectedSignals = Array.isArray(turn.expectedSignals) ? turn.expectedSignals : [];
  const matchedSignals = [];
  const missedSignals = [];

  for (const signal of expectedSignals) {
    const signalWords = signal
      .toLowerCase()
      .replace(/[^a-z0-9+#\s/-]+/g, ' ')
      .split(/[\s/]+/)
      .filter((w) => w.length >= 4 && !['with', 'from', 'that', 'this', 'into', 'your', 'path', 'step', 'over'].includes(w));

    const hit = signalWords.length === 0
      ? wordCount >= 25
      : signalWords.some((w) => lower.includes(w));

    if (hit) {
      matchedSignals.push(signal);
    } else {
      missedSignals.push(signal);
    }
  }

  const signalRatio = expectedSignals.length > 0
    ? matchedSignals.length / expectedSignals.length
    : 0.5;
  const keywordHits = countMatchedTokens(lower, keywords);
  const tradeoffHits = countMatchedTokens(lower, TRADEOFF_TOKENS);
  const clarityHits = countMatchedTokens(lower, CLARITY_STRUCTURE_TOKENS);
  const groundingHits = countMatchedTokens(lower, PROJECT_GROUNDING_TOKENS);

  const lengthFactor = wordCount >= 65
    ? 1
    : wordCount >= 40
      ? 0.88
      : wordCount >= 22
        ? 0.72
        : wordCount >= 10
          ? 0.48
          : 0.2;

  const MIN_EVIDENCE_WORDS = 15;
  const INSUFFICIENT_CAP = 15;
  const isTurnInsufficient = wordCount < MIN_EVIDENCE_WORDS;

  const projectTokens = uniqueStrings([
    ...(groundedContext.detectedLanguages || []),
    ...(groundedContext.detectedDependencies || []),
    groundedContext.projectTitle || '',
  ], 10).map((t) => t.toLowerCase()).filter((t) => t.length >= 3);
  const directProjectHits = countMatchedTokens(lower, projectTokens);

  let technicalCorrectness = clampScore(
    (22 + signalRatio * 48 + Math.min(20, keywordHits * 5) + (wordCount >= 35 ? 10 : 0)) * lengthFactor,
  );
  let architectureTradeoffs = clampScore(
    (18 + signalRatio * 34 + Math.min(36, tradeoffHits * 9) + (wordCount >= 40 ? 12 : 0)) * lengthFactor,
  );
  let problemSolvingClarity = clampScore(
    (20 + signalRatio * 32 + Math.min(32, clarityHits * 8) + (answer.includes('.') || answer.includes('\n') ? 16 : 6)) * lengthFactor,
  );
  let groundedProjectDepth = clampScore(
    (18 + signalRatio * 30 + Math.min(32, groundingHits * 6) + Math.min(20, directProjectHits * 8)) * lengthFactor,
  );

  if (isTurnInsufficient) {
    const cap = wordCount === 0
      ? 0
      : Math.min(INSUFFICIENT_CAP, Math.max(1, Math.round((wordCount / MIN_EVIDENCE_WORDS) * INSUFFICIENT_CAP)));
    technicalCorrectness = Math.min(cap, technicalCorrectness);
    architectureTradeoffs = Math.min(cap, architectureTradeoffs);
    problemSolvingClarity = Math.min(cap, problemSolvingClarity);
    groundedProjectDepth = Math.min(cap, groundedProjectDepth);
  }

  const criterionScores = [
    { key: 'technical_correctness', score: technicalCorrectness },
    { key: 'architecture_tradeoffs', score: architectureTradeoffs },
    { key: 'problem_solving_clarity', score: problemSolvingClarity },
    { key: 'grounded_project_depth', score: groundedProjectDepth },
  ];

  const weightedScore = clampScore(
    RUBRIC_CRITERIA.reduce((sum, criterion) => {
      const found = criterionScores.find((c) => c.key === criterion.key);
      return sum + ((found?.score || 0) * criterion.weight) / 100;
    }, 0),
  );

  const quoteResult = extractVerifiedQuoteFromAnswers([answer], keywords);
  const previewExcerpt = answer.length > 60 ? `${answer.slice(0, 57)}…` : answer;
  const conciseFeedback = stripDisallowedGuaranteeLanguage(
    isTurnInsufficient
      ? `Insufficient evidence (${wordCount} ${wordCount === 1 ? 'word' : 'words'}: "${previewExcerpt}"). A brief reply cannot demonstrate technical reasoning on ${turn.targetConcept || 'this prompt'}. Use STAR structure (Situation, Task, Action, Result) and aim for 80–150 words.`
      : matchedSignals.length >= Math.max(1, expectedSignals.length - 1) && weightedScore >= INTERVIEW_PASS_THRESHOLD
        ? `Strong coverage of ${turn.targetConcept || 'the core prompt'}. You addressed ${matchedSignals.length} of ${expectedSignals.length || 1} rubric signals with concrete technical reasoning.`
        : missedSignals.length > 0
          ? `Partial signal on ${turn.targetConcept || 'this topic'}. Strengthen your answer by explicitly addressing: ${missedSignals.slice(0, 2).join('; ')}.`
          : `Add deeper concrete mechanics, explicit trade-offs, and failure-mode handling for ${turn.targetConcept || 'this topic'}.`,
  );

  const followUpNote = isTurnInsufficient
    ? `Expand this answer to 80–150 words: state the Situation, Task, exact technical Action/trade-off you made, and measurable Result${missedSignals[0] ? ` (including ${missedSignals[0]})` : ''}.`
    : missedSignals.length > 0
      ? `Next time, explicitly mention ${missedSignals[0]} and explain the trade-off behind your choice.`
      : 'Good depth—consider quantifying latency, failure recovery, or verification steps to push into senior territory.';

  return {
    score: weightedScore,
    criterionScores,
    verbatimQuote: quoteResult.verbatimQuote,
    quoteVerified: quoteResult.verified,
    matchedSignals: isTurnInsufficient ? [] : matchedSignals,
    missedSignals: isTurnInsufficient ? expectedSignals : missedSignals,
    conciseFeedback,
    followUpNote,
  };
}

/**
 * Aggregates all answered turns into a 4-criterion weighted InterviewEvaluation
 * with verified verbatim quotes from the candidate's actual submitted responses.
 */
export function evaluateSessionDeterministically({
  session,
  turns = [],
  roadmapNodes = [],
} = {}) {
  const MIN_EVIDENCE_AVG_WORDS = 15;
  const INSUFFICIENT_CAP = 15;

  const answeredTurns = (turns || []).filter((t) => t.status === 'answered' && normalizeText(t.candidateAnswer));
  const candidateTexts = answeredTurns.map((t) => t.candidateAnswer);
  const groundedContext = session?.groundedContext || {};
  const totalPlannedTurns = Math.max(1, Number(session?.totalTurns) || (turns || []).length || 1);
  const completionRatio = Math.min(1, answeredTurns.length / totalPlannedTurns);
  const isIncomplete = answeredTurns.length < totalPlannedTurns;

  const totalWords = candidateTexts.reduce(
    (sum, text) => sum + normalizeText(text).split(/\s+/).filter(Boolean).length,
    0,
  );
  const avgWords = answeredTurns.length > 0 ? totalWords / answeredTurns.length : 0;
  const roundedAvgWords = Math.round(avgWords * 10) / 10;
  const isInsufficient = answeredTurns.length === 0 || avgWords < MIN_EVIDENCE_AVG_WORDS;

  const turnEvaluations = answeredTurns.map((turn) => ({
    turn,
    feedback: turn.turnFeedback?.criterionScores?.length
      ? turn.turnFeedback
      : evaluateTurnDeterministically(turn, turn.candidateAnswer, groundedContext),
  }));

  const insufficientCapScore = answeredTurns.length === 0
    ? 0
    : Math.min(
      INSUFFICIENT_CAP,
      Math.max(1, Math.round((avgWords / MIN_EVIDENCE_AVG_WORDS) * INSUFFICIENT_CAP * completionRatio)),
    );

  const criteria = RUBRIC_CRITERIA.map((criterion) => {
    const scores = turnEvaluations.map((entry) => {
      const item = (entry.feedback.criterionScores || []).find((c) => c.key === criterion.key);
      return item ? item.score : entry.feedback.score;
    });
    const rawAvgScore = scores.length > 0
      ? clampScore(scores.reduce((acc, s) => acc + s, 0) / scores.length)
      : 0;
    const scaledScore = isInsufficient
      ? Math.min(insufficientCapScore, rawAvgScore)
      : clampScore(rawAvgScore * completionRatio);
    const earnedPoints = Math.round(((scaledScore * criterion.weight) / 100) * 10) / 10;

    // Prefer a quote from a turn matching this competencyArea, else from any answered turn.
    const preferredAnswers = turnEvaluations
      .filter((entry) => entry.turn.competencyArea === criterion.key)
      .map((entry) => entry.turn.candidateAnswer);
    const focusKw = criterion.key === 'architecture_tradeoffs'
      ? TRADEOFF_TOKENS
      : criterion.key === 'problem_solving_clarity'
        ? CLARITY_STRUCTURE_TOKENS
        : criterion.key === 'grounded_project_depth'
          ? PROJECT_GROUNDING_TOKENS
          : (groundedContext.focusSkills || []);

    let quoteCheck = extractVerifiedQuoteFromAnswers(
      preferredAnswers.length > 0 ? preferredAnswers : candidateTexts,
      focusKw,
    );
    if (!quoteCheck.verified && candidateTexts.length > 0) {
      quoteCheck = extractVerifiedQuoteFromAnswers(candidateTexts, []);
    }

    const feedback = stripDisallowedGuaranteeLanguage(
      isInsufficient
        ? `Insufficient evidence (${roundedAvgWords} avg words across ${answeredTurns.length} of ${totalPlannedTurns} questions). Provide concrete STAR details, architecture choices, and trade-offs to evaluate ${criterion.label.toLowerCase()}.`
        : scaledScore >= 80
          ? `Strong ${criterion.label.toLowerCase()} across answered turns, supported by specific technical reasoning.`
          : scaledScore >= INTERVIEW_PASS_THRESHOLD
            ? `Solid ${criterion.label.toLowerCase()} meeting the readiness bar; sharpen edge-case and trade-off specificity.`
            : isIncomplete
              ? `Scaled for incomplete session (${answeredTurns.length} of ${totalPlannedTurns} questions answered). Complete all turns with concrete trade-offs and implementation specifics.`
              : `Developing ${criterion.label.toLowerCase()}. Expand answers with concrete design constraints, failure handling, and implementation specifics.`,
    );

    return {
      key: criterion.key,
      label: criterion.label,
      weight: criterion.weight,
      score: scaledScore,
      earnedPoints,
      verbatimQuote: quoteCheck.verbatimQuote,
      quoteVerified: quoteCheck.verified,
      feedback,
    };
  });

  const computedOverall = clampScore(
    criteria.reduce((sum, c) => sum + (c.score * c.weight) / 100, 0),
  );
  const overallScore = isInsufficient
    ? Math.min(insufficientCapScore, computedOverall)
    : computedOverall;
  const passed = !isInsufficient && answeredTurns.length > 0 && overallScore >= INTERVIEW_PASS_THRESHOLD;
  const readinessBand = isInsufficient ? 'needs_foundation' : deriveReadinessBand(overallScore);

  const strengths = isInsufficient
    ? []
    : criteria
      .filter((c) => c.score >= INTERVIEW_PASS_THRESHOLD)
      .map((c) => `${c.label} (${c.score}/100): ${c.feedback}`);

  const improvementAreas = isInsufficient
    ? [
      'Use STAR structure (Situation, Task, Action, Result) and aim for 80–150 words per answer.',
      `Only ${answeredTurns.length} of ${totalPlannedTurns} questions were answered (avg ${roundedAvgWords} words). Complete all prompts with concrete system constraints and trade-offs.`,
      'Reference specific API contracts, database schemas, debugging steps, and measurable outcomes.',
    ]
    : criteria
      .filter((c) => c.score < INTERVIEW_PASS_THRESHOLD)
      .map((c) => `Raise ${c.label} (currently ${c.score}/100): ${c.description}`);

  // Map missed signals to roadmap nodes when possible
  const nodeLookup = (roadmapNodes || []).map((n) => ({
    nodeId: String(n.nodeId || '').toUpperCase(),
    title: String(n.title || ''),
    haystack: `${n.nodeId || ''} ${n.title || ''} ${n.skillId || ''} ${n.nodeType || ''}`.toLowerCase(),
  }));

  const missedConcepts = [];
  const seenConcepts = new Set();

  for (const { turn, feedback } of turnEvaluations) {
    for (const signal of feedback.missedSignals || []) {
      const cleanSignal = normalizeText(signal);
      if (!cleanSignal || seenConcepts.has(cleanSignal.toLowerCase())) continue;
      seenConcepts.add(cleanSignal.toLowerCase());

      const tokens = cleanSignal.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
      const matchedNode = nodeLookup.find((node) => tokens.some((t) => node.haystack.includes(t)))
        || nodeLookup.find((node) => node.haystack.includes('interview'))
        || null;

      missedConcepts.push({
        concept: cleanSignal.slice(0, 180),
        whyItMatters: `Expected signal during "${turn.targetConcept || 'interview turn'}" to demonstrate production readiness.`,
        recommendedNodeId: matchedNode?.nodeId || '',
        recommendedNodeTitle: matchedNode?.title || '',
      });

      if (missedConcepts.length >= 6) break;
    }
    if (missedConcepts.length >= 6) break;
  }

  const summary = stripDisallowedGuaranteeLanguage(
    isInsufficient
      ? `Insufficient Evidence (${overallScore}/100): ${answeredTurns.length} of ${totalPlannedTurns} questions answered with an average of ${roundedAvgWords} words per response. Provide structured STAR responses (80–150 words) covering constraints, trade-offs, and measurable results.`
      : passed
        ? `Scored ${overallScore}/100 (${readinessBand.replace('_', ' ')}) across ${answeredTurns.length} of ${totalPlannedTurns} questions answered for ${session?.roleTitle || 'your target role'}. Evidence has been logged to your Career OS ledger.`
        : `Scored ${overallScore}/100 across ${answeredTurns.length} of ${totalPlannedTurns} questions answered (pass threshold: ${INTERVIEW_PASS_THRESHOLD}). Review the missed rubric signals and retry after strengthening the highlighted roadmap nodes.`,
  );

  return {
    overallScore,
    passThreshold: INTERVIEW_PASS_THRESHOLD,
    passed,
    readinessBand,
    criteria,
    strengths: strengths.slice(0, 4),
    improvementAreas: improvementAreas.slice(0, 4),
    missedConcepts,
    summary,
    disclaimer: FORMATIVE_DISCLAIMER,
    evaluatorMode: 'deterministic',
    evaluatorVersion: INTERVIEW_ENGINE_VERSION,
  };
}

/**
 * Merges optional AI narrative feedback into a deterministic evaluation while
 * strictly preserving verified verbatim quotes and stripping guarantee language.
 */
export function mergeVerifiedAiEvaluation(baseEvaluation, aiOverride, candidateTexts = []) {
  if (!aiOverride || typeof aiOverride !== 'object') {
    return baseEvaluation;
  }

  // Never allow AI narrative enrichment to inflate or invent strengths when evidence is insufficient
  const isInsufficientBase = (Number(baseEvaluation?.overallScore) || 0) <= 15;
  if (isInsufficientBase) {
    return {
      ...baseEvaluation,
      strengths: [],
    };
  }

  const nextCriteria = baseEvaluation.criteria.map((criterion) => {
    const aiCrit = Array.isArray(aiOverride.criteria)
      ? aiOverride.criteria.find((c) => c?.key === criterion.key)
      : null;
    if (!aiCrit) return criterion;

    const quoteCheck = verifyVerbatimQuote(aiCrit.verbatimQuote, candidateTexts);
    const cleanedFeedback = stripDisallowedGuaranteeLanguage(aiCrit.feedback);

    return {
      ...criterion,
      verbatimQuote: quoteCheck.verified ? quoteCheck.verbatimQuote : criterion.verbatimQuote,
      quoteVerified: quoteCheck.verified ? true : criterion.quoteVerified,
      feedback: cleanedFeedback.length >= 16 ? cleanedFeedback.slice(0, 800) : criterion.feedback,
    };
  });

  const cleanedSummary = stripDisallowedGuaranteeLanguage(aiOverride.summary);
  const hasPassingCriterion = nextCriteria.some(
    (c) => (Number(c.score) || 0) >= (baseEvaluation.passThreshold || INTERVIEW_PASS_THRESHOLD),
  );
  const cleanedStrengths = hasPassingCriterion && Array.isArray(aiOverride.strengths)
    ? aiOverride.strengths.map(stripDisallowedGuaranteeLanguage).filter(Boolean).slice(0, 4)
    : [];
  const cleanedImprovements = Array.isArray(aiOverride.improvementAreas)
    ? aiOverride.improvementAreas.map(stripDisallowedGuaranteeLanguage).filter(Boolean).slice(0, 4)
    : [];

  return {
    ...baseEvaluation,
    criteria: nextCriteria,
    strengths: cleanedStrengths.length > 0 ? cleanedStrengths : baseEvaluation.strengths,
    improvementAreas: cleanedImprovements.length > 0 ? cleanedImprovements : baseEvaluation.improvementAreas,
    summary: cleanedSummary.length >= 20 ? cleanedSummary.slice(0, 1600) : baseEvaluation.summary,
    disclaimer: FORMATIVE_DISCLAIMER,
    evaluatorMode: aiOverride.provider === 'groq'
      ? 'groq_verified'
      : aiOverride.provider === 'gemini'
        ? 'gemini_verified'
        : 'deterministic',
  };
}

/**
 * Sanitizes an InterviewTurn for client responses.
 * CRITICAL SECURITY INVARIANT: Never expose `expectedSignals` or `rubricFocusKeywords`
 * while `turn.status !== 'answered'`.
 */
export function sanitizeTurnForClient(turn) {
  if (!turn) return null;
  const isAnswered = turn.status === 'answered';
  const base = {
    id: String(turn._id),
    sessionId: String(turn.sessionId),
    turnIndex: turn.turnIndex,
    turnKind: turn.turnKind,
    competencyArea: turn.competencyArea,
    targetConcept: turn.targetConcept || '',
    promptText: turn.promptText,
    contextCue: turn.contextCue || '',
    status: turn.status,
    candidateAnswer: isAnswered ? (turn.candidateAnswer || '') : '',
    elapsedSeconds: turn.elapsedSeconds || 0,
    turnFeedback: isAnswered ? (turn.turnFeedback || null) : null,
    promptedAt: turn.promptedAt instanceof Date ? turn.promptedAt.toISOString() : (turn.promptedAt || null),
    answeredAt: turn.answeredAt instanceof Date ? turn.answeredAt.toISOString() : (turn.answeredAt || null),
  };

  if (isAnswered) {
    base.expectedSignals = Array.isArray(turn.expectedSignals) ? turn.expectedSignals : [];
  }

  return base;
}

export function sanitizeSessionForClient(session) {
  if (!session) return null;
  return {
    id: String(session._id),
    roleId: session.roleId || '',
    roleTitle: session.roleTitle || '',
    sessionType: session.sessionType,
    difficulty: session.difficulty,
    title: session.title,
    focusNodeId: session.focusNodeId || '',
    focusSkillIds: Array.isArray(session.focusSkillIds) ? session.focusSkillIds : [],
    targetEvidenceItemId: session.targetEvidenceItemId ? String(session.targetEvidenceItemId) : null,
    groundedContext: session.groundedContext || {},
    status: session.status,
    totalTurns: session.totalTurns,
    currentTurnIndex: session.currentTurnIndex,
    aiEnrichmentMode: session.aiEnrichmentMode || 'deterministic',
    evaluationId: session.evaluationId ? String(session.evaluationId) : null,
    resultingEvidenceItemId: session.resultingEvidenceItemId ? String(session.resultingEvidenceItemId) : null,
    verificationCheckId: session.verificationCheckId ? String(session.verificationCheckId) : null,
    advancedNodeIds: Array.isArray(session.advancedNodeIds) ? session.advancedNodeIds : [],
    overallScore: session.overallScore ?? null,
    passed: session.passed ?? null,
    startedAt: session.startedAt instanceof Date ? session.startedAt.toISOString() : (session.startedAt || null),
    lastActivityAt: session.lastActivityAt instanceof Date ? session.lastActivityAt.toISOString() : (session.lastActivityAt || null),
    completedAt: session.completedAt instanceof Date ? session.completedAt.toISOString() : (session.completedAt || null),
    abandonedAt: session.abandonedAt instanceof Date ? session.abandonedAt.toISOString() : (session.abandonedAt || null),
  };
}

export function sanitizeEvaluationForClient(evaluation) {
  if (!evaluation) return null;
  return {
    id: String(evaluation._id),
    sessionId: String(evaluation.sessionId),
    roleId: evaluation.roleId || '',
    overallScore: evaluation.overallScore,
    passThreshold: evaluation.passThreshold,
    passed: evaluation.passed,
    readinessBand: evaluation.readinessBand,
    criteria: Array.isArray(evaluation.criteria) ? evaluation.criteria : [],
    strengths: Array.isArray(evaluation.strengths) ? evaluation.strengths : [],
    improvementAreas: Array.isArray(evaluation.improvementAreas) ? evaluation.improvementAreas : [],
    missedConcepts: Array.isArray(evaluation.missedConcepts) ? evaluation.missedConcepts : [],
    summary: evaluation.summary || '',
    disclaimer: evaluation.disclaimer || FORMATIVE_DISCLAIMER,
    evaluatorMode: evaluation.evaluatorMode || 'deterministic',
    evaluatorVersion: evaluation.evaluatorVersion || INTERVIEW_ENGINE_VERSION,
    resultingEvidenceItemId: evaluation.resultingEvidenceItemId ? String(evaluation.resultingEvidenceItemId) : null,
    verificationCheckId: evaluation.verificationCheckId ? String(evaluation.verificationCheckId) : null,
    advancedNodeIds: Array.isArray(evaluation.advancedNodeIds) ? evaluation.advancedNodeIds : [],
    evaluatedAt: evaluation.evaluatedAt instanceof Date ? evaluation.evaluatedAt.toISOString() : (evaluation.evaluatedAt || null),
  };
}
