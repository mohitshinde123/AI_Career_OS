import test from 'node:test';
import assert from 'node:assert/strict';
import { isEligibleResumeRoadmapRow } from '../../src/modules/resumes/resume-roadmap-import.service.js';

test('roadmap import eligibility accepts only completed or verified nodes of the selected type', () => {
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'skill', state: 'completed' }, 'skills'), true);
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'skill', state: 'verified' }, 'skills'), true);
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'project', state: 'completed' }, 'projects'), true);
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'project', state: 'verified' }, 'projects'), true);
  for (const state of ['locked', 'unlocked', 'in_progress']) {
    assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'skill', state }, 'skills'), false);
    assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'project', state }, 'projects'), false);
  }
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'technology', state: 'completed' }, 'skills'), false);
  assert.equal(isEligibleResumeRoadmapRow({ nodeType: 'skill', state: 'completed' }, 'projects'), false);
});
