import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateGitHubVerificationRubric,
  evaluateNonGitHubEvidence,
  extractDependencyNamesFromPackageJson,
  getHigherTier,
  getTierLabel,
  matchRepoSignalsToSkills,
  VERIFICATION_LADDER_STEPS,
} from './evidence-verifier.engine.js';

test('Verification Ladder exposes the 4 required founder tiers in order', () => {
  assert.deepEqual(
    VERIFICATION_LADDER_STEPS.map((s) => s.label),
    ['Completed', 'Evidence Submitted', 'System Verified', 'Assessment Verified'],
  );
  assert.equal(getTierLabel('system_verified'), 'System Verified');
  assert.equal(getHigherTier('self_reported', 'system_verified'), 'system_verified');
  assert.equal(getHigherTier('externally_validated', 'system_verified'), 'externally_validated');
});

test('matchRepoSignalsToSkills maps GitHub languages and package.json deps to canonical role skills', () => {
  const deps = extractDependencyNamesFromPackageJson({
    dependencies: { react: '^19.0.0', express: '^5.0.0', mongoose: '^8.0.0' },
    devDependencies: { vitest: '^2.0.0', tailwindcss: '^4.0.0' },
  });

  const result = matchRepoSignalsToSkills({
    detectedLanguages: ['JavaScript', 'CSS'],
    detectedDependencies: deps,
    repoDescription: 'Full-stack SaaS app',
    canonicalSkills: [
      { skillId: 'javascript', name: 'JavaScript', aliases: ['js'] },
      { skillId: 'react', name: 'React', aliases: ['reactjs'] },
      { skillId: 'nodejs', name: 'Node.js', aliases: ['node'] },
      { skillId: 'mongodb', name: 'MongoDB', aliases: ['mongoose'] },
      { skillId: 'testing', name: 'Automated Testing', aliases: ['vitest', 'jest'] },
    ],
    roleRequirements: [
      { skillId: 'javascript', skillName: 'JavaScript' },
      { skillId: 'react', skillName: 'React' },
      { skillId: 'nodejs', skillName: 'Node.js' },
      { skillId: 'mongodb', skillName: 'MongoDB' },
    ],
  });

  assert.equal(result.matchedRoleSkillIds.includes('react'), true);
  assert.equal(result.matchedRoleSkillIds.includes('nodejs'), true);
  assert.equal(result.matchedRoleSkillIds.includes('mongodb'), true);
  assert.equal(result.matchedRoleSkillIds.includes('javascript'), true);
  assert.equal(result.matchedSkillIds.includes('testing'), true);
});

test('evaluateGitHubVerificationRubric grants System Verified at >= 70 with required gates', () => {
  const res = evaluateGitHubVerificationRubric({
    repoMetadata: {
      accessible: true,
      isPrivate: false,
      owner: 'priyadev',
      repo: 'mern-tracker',
      commitCountChecked: 14,
      readmePresent: true,
      readmeBytes: 980,
      detectedLanguages: ['JavaScript', 'CSS'],
      authorMatchedProfile: true,
    },
    matchedRoleSkillIds: ['react', 'nodejs', 'mongodb'],
    matchedSkillIds: ['react', 'nodejs', 'mongodb'],
    liveUrlProbe: { ok: true, statusCode: 200 },
    profileGithubUsername: 'priyadev',
  });

  assert.equal(res.tier, 'system_verified');
  assert.equal(res.status, 'passed');
  assert.equal(res.score, 100);
  assert.equal(res.failureReasons.length, 0);
});

test('evaluateGitHubVerificationRubric blocks System Verification when commits < 3', () => {
  const res = evaluateGitHubVerificationRubric({
    repoMetadata: {
      accessible: true,
      isPrivate: false,
      owner: 'starter',
      repo: 'empty-demo',
      commitCountChecked: 1,
      readmePresent: true,
      readmeBytes: 500,
      detectedLanguages: ['JavaScript'],
    },
    matchedRoleSkillIds: ['react'],
    matchedSkillIds: ['react'],
    liveUrlProbe: { ok: true, statusCode: 200 },
    profileGithubUsername: 'starter',
  });

  assert.equal(res.tier, 'artifact_submitted');
  assert.equal(res.status, 'needs_attention');
  assert.equal(res.failureReasons.some((r) => r.includes('3 commits')), true);
});

test('evaluateGitHubVerificationRubric degrades gracefully on inconclusive rate limit', () => {
  const res = evaluateGitHubVerificationRubric({
    repoMetadata: { inconclusive: true, inconclusiveReason: 'GitHub API rate limit reached.' },
  });
  assert.equal(res.tier, 'artifact_submitted');
  assert.equal(res.status, 'inconclusive');
});

test('evaluateNonGitHubEvidence assigns self_reported to learning_note and artifact_submitted to HTTPS link', () => {
  const note = evaluateNonGitHubEvidence({ evidenceType: 'learning_note' });
  assert.equal(note.tier, 'self_reported');
  assert.equal(note.status, 'passed');

  const link = evaluateNonGitHubEvidence({
    evidenceType: 'artifact_link',
    referenceUrl: 'https://demo.example.com',
    liveUrlProbe: { ok: true, statusCode: 200 },
  });
  assert.equal(link.tier, 'artifact_submitted');
  assert.equal(link.status, 'passed');
});
