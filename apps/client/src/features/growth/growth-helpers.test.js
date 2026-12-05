import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COACH_MEMORY_CATEGORY_LABELS,
  COACH_MEMORY_CATEGORY_OPTIONS,
  OUTCOME_STATUS_META,
  OUTCOME_STATUS_ORDER,
  buildPublicProfilePath,
  formatInterviewBand,
  formatScorePercent,
  sanitizePublicHandleInput,
  validatePublicHandle,
} from './growth-helpers.js';

test('sanitizePublicHandleInput normalizes handles to lowercase URL-safe slugs', () => {
  assert.equal(sanitizePublicHandleInput('@Asha_Dev!! 99'), 'ashadev99');
  assert.equal(sanitizePublicHandleInput('Asha--Verma'), 'asha-verma');
  assert.equal(sanitizePublicHandleInput('a'.repeat(45)).length, 30);
});

test('validatePublicHandle accepts valid slugs and rejects malformed or reserved handles', () => {
  assert.deepEqual(validatePublicHandle(''), { valid: true, handle: '', error: '' });
  assert.deepEqual(validatePublicHandle('asha-dev'), { valid: true, handle: 'asha-dev', error: '' });

  assert.equal(validatePublicHandle('ab').valid, false);
  assert.equal(validatePublicHandle('-asha').valid, false);
  assert.equal(validatePublicHandle('asha-').valid, false);
  assert.equal(validatePublicHandle('admin').valid, false);
  assert.equal(validatePublicHandle('coach').valid, false);
  assert.equal(validatePublicHandle('outcomes').valid, false);
});

test('buildPublicProfilePath and formatting helpers produce clean outputs', () => {
  assert.equal(buildPublicProfilePath('asha-dev'), '/u/asha-dev');
  assert.equal(buildPublicProfilePath(''), '');
  assert.equal(formatScorePercent(84.4), '84%');
  assert.equal(formatScorePercent(null), '—');
  assert.equal(formatInterviewBand('interview_ready'), 'Interview Ready');
  assert.equal(formatInterviewBand(''), 'In Progress');
});

test('Growth metadata covers all outcome statuses and coach memory categories', () => {
  for (const status of OUTCOME_STATUS_ORDER) {
    assert.ok(OUTCOME_STATUS_META[status]?.label, `Missing meta for ${status}`);
  }
  for (const opt of COACH_MEMORY_CATEGORY_OPTIONS) {
    assert.equal(COACH_MEMORY_CATEGORY_LABELS[opt.value], opt.label);
  }
});
