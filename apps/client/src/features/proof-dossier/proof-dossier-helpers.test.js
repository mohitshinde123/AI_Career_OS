import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DEFENSE_PROMPTS,
  formatCtcLpa,
  formatFitMeta,
  formatNoticeDays,
  isSafeExternalUrl,
  sanitizeHandleInput,
} from './proof-dossier-helpers.js';

test('client isSafeExternalUrl blocks dangerous schemes and private hosts while allowing public links', () => {
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,hi'), false);
  assert.equal(isSafeExternalUrl('http://localhost:3000'), false);
  assert.equal(isSafeExternalUrl('http://127.0.0.1/admin'), false);
  assert.equal(isSafeExternalUrl('http://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isSafeExternalUrl('https://user:pass@github.com/org/repo'), false);
  assert.equal(isSafeExternalUrl('https://[::1]/'), false);

  assert.equal(isSafeExternalUrl('https://github.com/org/repo'), true);
  assert.equal(isSafeExternalUrl('https://demo.talentbridge.dev'), true);
});

test('proof-dossier helpers format handles, CTC, notice period, fit metadata, and 3 defense prompts', () => {
  assert.equal(DEFAULT_DEFENSE_PROMPTS.length, 3);
  assert.equal(sanitizeHandleInput('  Aarav_Builds!! 2026  '), 'aarav-builds-2026');
  assert.equal(formatCtcLpa(18), '18 LPA');
  assert.equal(formatCtcLpa(null), 'Not specified');
  assert.equal(formatNoticeDays(0), 'Immediate');
  assert.equal(formatNoticeDays(30), '30 days');
  assert.equal(formatFitMeta({ status: 'aligned', label: 'Within band' }).shortTag, 'Aligned');
  assert.equal(formatFitMeta({ status: 'above_budget', label: 'Above budget' }).shortTag, 'Above budget');
});
