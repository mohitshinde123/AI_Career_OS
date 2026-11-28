import { ResumeAIError } from './resume-ai.errors.js';

const MAX_EXTRACTED_CHARACTERS = 60000;
const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function sanitizeExtractedText(value) {
  return String(value || '')
    .replace(/\u0000/g, '')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\t ]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_EXTRACTED_CHARACTERS);
}

export function validateResumeFileSignature(file) {
  if (!file?.buffer || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new ResumeAIError('Choose a PDF or DOCX file to import.', 400, 'RESUME_FILE_REQUIRED');
  }
  const name = String(file.originalname || '').toLowerCase();
  if (name.endsWith('.pdf') && file.mimetype === PDF_MIME && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'pdf';
  }
  const isZip = file.buffer.length > 4
    && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b
    && [0x03, 0x05, 0x07].includes(file.buffer[2])
    && [0x04, 0x06, 0x08].includes(file.buffer[3]);
  if (name.endsWith('.docx') && file.mimetype === DOCX_MIME && isZip) return 'docx';
  throw new ResumeAIError('The file extension, MIME type and file signature must match a valid PDF or DOCX.', 415, 'UNSUPPORTED_RESUME_FILE');
}

export async function extractResumeText(file) {
  const type = validateResumeFileSignature(file);
  let text = '';
  try {
    if (type === 'pdf') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: file.buffer });
      try {
        const result = await parser.getText();
        if (Number(result?.total || 0) > 30) {
          throw new ResumeAIError('The PDF is longer than the supported 30-page import limit.', 413, 'RESUME_TOO_MANY_PAGES');
        }
        text = result?.text || '';
      } finally {
        await parser.destroy();
      }
    } else {
      const mammothModule = await import('mammoth');
      const mammoth = mammothModule.default || mammothModule;
      const result = await mammoth.extractRawText({ buffer: file.buffer });
      text = result?.value || '';
    }
  } catch (error) {
    if (error instanceof ResumeAIError) throw error;
    throw new ResumeAIError('Text could not be extracted. The file may be encrypted, damaged or image-only.', 422, 'RESUME_TEXT_EXTRACTION_FAILED');
  }

  const sanitized = sanitizeExtractedText(text);
  if (sanitized.length < 40) {
    throw new ResumeAIError('The document contains too little selectable text. Scanned-image OCR is not supported.', 422, 'RESUME_TEXT_EXTRACTION_FAILED');
  }
  return { text: sanitized, sourceType: type };
}
