import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_AVATAR_RAW_FILE_BYTES,
  computeSquareCenterCrop,
  getAvatarInitials,
  isRenderableAvatarUrl,
  validateAvatarFileMeta,
} from './avatar-upload.js';

test('getAvatarInitials derives crisp initials from preferred name, fallback name, or email', () => {
  assert.equal(getAvatarInitials('Asha Devi'), 'AD');
  assert.equal(getAvatarInitials('rohan'), 'RO');
  assert.equal(getAvatarInitials('X'), 'X');
  assert.equal(getAvatarInitials('', 'Priya Sharma'), 'PS');
  assert.equal(getAvatarInitials('', '', 'rohan.kumar@example.com'), 'RK');
  assert.equal(getAvatarInitials('', '', ''), 'TB');
});

test('validateAvatarFileMeta enforces JPEG/PNG/WebP MIME types and 5MB cap', () => {
  assert.equal(validateAvatarFileMeta({ type: 'image/jpeg', size: 120_000 }).valid, true);
  assert.equal(validateAvatarFileMeta({ type: 'image/png', size: 2_000_000 }).valid, true);
  assert.equal(validateAvatarFileMeta({ type: 'image/webp', size: MAX_AVATAR_RAW_FILE_BYTES }).valid, true);

  const badType = validateAvatarFileMeta({ type: 'image/svg+xml', size: 1024 });
  assert.equal(badType.valid, false);
  assert.match(badType.error, /JPEG, PNG, or WebP/);

  const tooBig = validateAvatarFileMeta({ type: 'image/jpeg', size: MAX_AVATAR_RAW_FILE_BYTES + 1 });
  assert.equal(tooBig.valid, false);
  assert.match(tooBig.error, /5MB/);

  const emptyFile = validateAvatarFileMeta({ type: 'image/png', size: 0 });
  assert.equal(emptyFile.valid, false);
});

test('computeSquareCenterCrop centers 1:1 crop on landscape, portrait, and square images', () => {
  assert.deepEqual(computeSquareCenterCrop(1200, 800), { sx: 200, sy: 0, sSize: 800 });
  assert.deepEqual(computeSquareCenterCrop(600, 1000), { sx: 0, sy: 200, sSize: 600 });
  assert.deepEqual(computeSquareCenterCrop(512, 512), { sx: 0, sy: 0, sSize: 512 });
  assert.deepEqual(computeSquareCenterCrop(0, 100), { sx: 0, sy: 0, sSize: 0 });
});

test('isRenderableAvatarUrl accepts safe base64 JPEG/PNG/WebP or HTTPS URLs and blocks unsafe schemes', () => {
  assert.equal(isRenderableAvatarUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isRenderableAvatarUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isRenderableAvatarUrl('https://cdn.example.com/avatar.webp'), true);
  assert.equal(isRenderableAvatarUrl(''), false);
  assert.equal(isRenderableAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isRenderableAvatarUrl('javascript:alert(1)'), false);
});
