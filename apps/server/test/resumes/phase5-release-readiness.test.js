import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { renderCoverLetterPdf } from '../../src/modules/resumes/resume-pdf.service.js';
import { containsUnsupportedNumericClaims } from '../../src/modules/resumes/resume-content-facts.js';
import { uploadResumeFile } from '../../src/modules/resumes/resume-upload.middleware.js';
import { requireAuth } from '../../src/middleware/require-auth.js';

test('renderCoverLetterPdf produces a valid PDF buffer and safe filename', async () => {
  const result = await renderCoverLetterPdf({
    applicantName: 'Mohit Shinde',
    roleTitle: 'Full Stack Developer',
    companyName: 'TalentBridge',
    subject: 'Application for Full Stack Developer Position',
    body: 'Dear Hiring Manager,\n\nI am writing to express my interest in the role.\n\nSincerely,\nMohit Shinde',
  });

  assert.ok(Buffer.isBuffer(result.buffer));
  assert.equal(result.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(result.filename.endsWith('-cover-letter.pdf'));
});

test('containsUnsupportedNumericClaims flags ungrounded metrics', () => {
  const facts = ['Built full-stack web apps with React, Node.js, and MongoDB.'];
  assert.equal(containsUnsupportedNumericClaims('Improved latency by 85% across 10M users.', facts), true);
  assert.equal(containsUnsupportedNumericClaims('Built scalable web applications using React and Node.js.', facts), false);
});

test('uploadResumeFile rejects unsupported file types with 415', async () => {
  const boundary = '----tbBoundary';
  const payload = Buffer.from([
    '--' + boundary,
    'Content-Disposition: form-data; name="file"; filename="resume.txt"',
    'Content-Type: text/plain',
    '',
    'plain text resume',
    '--' + boundary + '--',
    '',
  ].join('\r\n'), 'utf8');

  const req = new PassThrough();
  req.headers = {
    'content-type': 'multipart/form-data; boundary=' + boundary,
    'content-length': String(payload.length),
  };
  req.method = 'POST';

  const res = new PassThrough();
  res.statusCode = 200;
  res.setHeader = () => {};
  res.getHeader = () => undefined;
  res.removeHeader = () => {};
  res.writeHead = () => {};

  let caughtError = null;
  await new Promise((resolve) => {
    uploadResumeFile(req, res, (err) => {
      caughtError = err || null;
      resolve();
    });
    setImmediate(() => {
      req.end(payload);
    });
  });

  assert.ok(caughtError, 'Expected uploadResumeFile to pass an error');
  assert.equal(caughtError.statusCode, 415);
  assert.equal(caughtError.code, 'UNSUPPORTED_RESUME_FILE');
});

test('requireAuth forwards missing Clerk context error to next()', async () => {
  const req = { requestId: 'req-unauth-1', headers: {} };
  let forwardedError = null;
  const res = {
    status() {
      return { json() {} };
    },
  };

  await requireAuth(req, res, (err) => {
    forwardedError = err || null;
  });

  assert.ok(forwardedError, 'Expected requireAuth to forward missing Clerk context error to next()');
});
