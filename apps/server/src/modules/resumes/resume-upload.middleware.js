import { ResumeAIError } from './resume-ai.errors.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

let uploadFactoryPromise;

async function createUploadMiddleware() {
  const multerModule = await import('multer');
  const multer = multerModule.default || multerModule;
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_FILE_BYTES,
      files: 1,
      fields: 5,
      fieldNameSize: 100,
      fieldSize: 8 * 1024,
      parts: 6,
    },
    fileFilter(_req, file, callback) {
      const extension = String(file.originalname || '').toLowerCase().split('.').pop();
      const validPdf = extension === 'pdf' && file.mimetype === 'application/pdf';
      const validDocx = extension === 'docx'
        && file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (!ALLOWED_TYPES.has(file.mimetype) || (!validPdf && !validDocx)) {
        callback(new ResumeAIError('Upload a PDF or DOCX resume.', 415, 'UNSUPPORTED_RESUME_FILE'));
        return;
      }
      callback(null, true);
    },
  }).single('file');
}

export function uploadResumeFile(req, res, next) {
  if (!uploadFactoryPromise) uploadFactoryPromise = createUploadMiddleware();
  uploadFactoryPromise.then((middleware) => {
    middleware(req, res, (error) => {
      if (!error) return next();
      if (error?.code === 'LIMIT_FILE_SIZE') {
        return next(new ResumeAIError('The resume file must be 5 MB or smaller.', 413, 'RESUME_FILE_TOO_LARGE'));
      }
      if (error?.code === 'LIMIT_FILE_COUNT' || error?.code === 'LIMIT_UNEXPECTED_FILE') {
        return next(new ResumeAIError('Upload exactly one file using the file field.', 400, 'INVALID_RESUME_UPLOAD'));
      }
      if (error instanceof ResumeAIError) return next(error);
      return next(new ResumeAIError('The uploaded file could not be processed.', 400, 'INVALID_RESUME_UPLOAD'));
    });
  }).catch(() => next(new ResumeAIError('File upload support is not installed. Run npm install for the server workspace.', 503, 'UPLOAD_NOT_CONFIGURED')));
}

export const RESUME_UPLOAD_MAX_BYTES = MAX_FILE_BYTES;
