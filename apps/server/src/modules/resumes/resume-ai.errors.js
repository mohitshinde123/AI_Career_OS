export class ResumeAIError extends Error {
  constructor(message, statusCode = 502, code = 'AI_PROVIDER_FAILED', details = undefined) {
    super(message);
    this.name = 'ResumeAIError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function providerNotConfigured() {
  return new ResumeAIError(
    'AI features are not configured. Ask the administrator to add GEMINI_API_KEY.',
    503,
    'AI_PROVIDER_NOT_CONFIGURED',
  );
}
