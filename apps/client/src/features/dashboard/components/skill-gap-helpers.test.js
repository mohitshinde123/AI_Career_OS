import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveSkillGapAction,
  resolveSkillGapTargetNodeId,
  shouldShowResumeImportBanner,
} from './skill-gap-helpers.js';

test('resolveSkillGapAction returns Prove Skill deep-link for unblocked claimed_unverified gap', () => {
  const action = resolveSkillGapAction(
    {
      skillId: 'semantic-html',
      status: 'claimed_unverified',
      dependency: { status: 'ready', linkedNodeIds: ['NODE_SEMANTIC_HTML'] },
      phase7Signal: { actionEligibility: 'ready_now', targetNodeIds: ['NODE_SEMANTIC_HTML'] },
    },
    { roadmapInitialized: true },
  );

  assert.deepEqual(action, {
    label: 'Prove Skill',
    to: '/roadmap?node=NODE_SEMANTIC_HTML',
    nodeId: 'NODE_SEMANTIC_HTML',
    tone: 'primary',
  });
});

test('resolveSkillGapAction returns Open Roadmap deep-link for unblocked missing or in_progress gap', () => {
  const missingAction = resolveSkillGapAction(
    {
      skillId: 'responsive-css',
      status: 'missing',
      dependency: { status: 'ready', linkedNodeIds: ['NODE_RESPONSIVE_CSS'] },
      phase7Signal: { actionEligibility: 'ready_now', targetNodeIds: ['NODE_RESPONSIVE_CSS'] },
    },
    { roadmapInitialized: true },
  );
  assert.equal(missingAction.label, 'Open Roadmap');
  assert.equal(missingAction.to, '/roadmap?node=NODE_RESPONSIVE_CSS');

  const inProgressAction = resolveSkillGapAction(
    {
      skillId: 'web-platform',
      status: 'in_progress',
      dependency: { status: 'ready', linkedNodeIds: ['NODE_WEB_PLATFORM'] },
      phase7Signal: { actionEligibility: 'continue_active', targetNodeIds: ['NODE_WEB_PLATFORM'] },
    },
    { roadmapInitialized: true },
  );
  assert.equal(inProgressAction.label, 'Open Roadmap');
  assert.equal(inProgressAction.to, '/roadmap?node=NODE_WEB_PLATFORM');
});

test('resolveSkillGapAction returns View Node deep-link when gap is dependency-blocked', () => {
  const action = resolveSkillGapAction(
    {
      skillId: 'express-js',
      status: 'claimed_unverified',
      dependency: { status: 'blocked', linkedNodeIds: ['NODE_EXPRESS_API'] },
      phase7Signal: { actionEligibility: 'blocked_by_dependency', targetNodeIds: ['NODE_EXPRESS_API'] },
    },
    { roadmapInitialized: true },
  );

  assert.deepEqual(action, {
    label: 'View Node',
    to: '/roadmap?node=NODE_EXPRESS_API',
    nodeId: 'NODE_EXPRESS_API',
    tone: 'muted',
  });
});

test('resolveSkillGapAction falls back to /roadmap when roadmap is uninitialized or node is missing', () => {
  const uninit = resolveSkillGapAction(
    {
      status: 'missing',
      dependency: { status: 'ready', linkedNodeIds: ['NODE_WEB_PLATFORM'] },
      phase7Signal: { actionEligibility: 'needs_roadmap_init', targetNodeIds: ['NODE_WEB_PLATFORM'] },
    },
    { roadmapInitialized: false },
  );
  assert.equal(uninit.label, 'Open Roadmap');
  assert.equal(uninit.to, '/roadmap');

  const noNode = resolveSkillGapAction(
    { status: 'missing', dependency: { status: 'ready', linkedNodeIds: [] } },
    { roadmapInitialized: true },
  );
  assert.equal(noNode.label, 'Open Roadmap');
  assert.equal(noNode.to, '/roadmap');
  assert.equal(resolveSkillGapTargetNodeId({}), '');
});

test('shouldShowResumeImportBanner stays true whenever activeResumeCount is 0 unless dismissed', () => {
  assert.equal(shouldShowResumeImportBanner({ activeResumeCount: 0 }), true);
  assert.equal(shouldShowResumeImportBanner({ activeResumeCount: 0, dismissed: true }), false);
  assert.equal(shouldShowResumeImportBanner({ activeResumeCount: 1 }), false);
});
