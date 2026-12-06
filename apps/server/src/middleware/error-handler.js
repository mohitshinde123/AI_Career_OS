function formatZodDetails(error) {
  const issues = Array.isArray(error?.issues)
    ? error.issues
    : [];

  return issues.map((issue) => ({
    field: Array.isArray(issue.path)
      ? issue.path.map(String).join('.')
      : '',
    message: issue.message || 'Invalid value.',
  }));
}

function formatMongooseDetails(error) {
  const validationErrors = error?.errors;

  if (
    validationErrors
    && typeof validationErrors === 'object'
  ) {
    const details = Object.entries(validationErrors).map(
      ([fieldPath, fieldError]) => ({
        field: fieldError?.path || fieldPath,
        message: fieldError?.message || 'Invalid value.',
      }),
    );

    if (details.length) {
      return details;
    }
  }

  if (error?.path || error?.message) {
    return [{
      field: error.path || '',
      message: error.message || 'Invalid value.',
    }];
  }

  return [{
    field: '',
    message: 'The submitted data is invalid.',
  }];
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'The requested API endpoint does not exist.',
      requestId: req.requestId,
    },
  });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const retryAfterSeconds = Number(error?.details?.retryAfterSeconds);
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds >= 0) {
    res.setHeader?.('Retry-After', String(Math.max(1, Math.ceil(retryAfterSeconds))));
  }

  // Zod request and shared-contract validation errors.
  if (error?.name === 'ZodError' || Array.isArray(error?.issues)) {
    const details = formatZodDetails(error);

    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Check the submitted fields and try again.',
        details,
        fields: details,
        requestId: req.requestId,
      },
    });
  }

  // Mongoose document validation and casting errors.
  if (
    error?.name === 'ValidationError'
    || error?.name === 'CastError'
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_DATA',
        message: 'The submitted data could not be saved.',
        details: formatMongooseDetails(error),
        requestId: req.requestId,
      },
    });
  }

  if (error?.type === 'entity.too.large' || error?.status === 413 || error?.statusCode === 413) {
    return res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'The submitted payload exceeds the maximum allowed size.',
        requestId: req.requestId,
      },
    });
  }

  const clientStatus = Number.isInteger(error?.statusCode)
    ? error.statusCode
    : (Number.isInteger(error?.status) ? error.status : null);

  if (clientStatus && clientStatus >= 400 && clientStatus < 500) {
    return res.status(clientStatus).json({
      error: {
        code: error.code || 'REQUEST_REJECTED',
        message: error.message || 'The request could not be completed.',
        ...(error.details !== undefined
          ? { details: error.details }
          : {}),
        requestId: req.requestId,
      },
    });
  }

  if (error?.code === 'RATE_LIMIT_STORE_UNAVAILABLE') {
    return res.status(503).json({
      error: {
        code: error.code,
        message: error.message,
        requestId: req.requestId,
      },
    });
  }

  if (/clerkMiddleware/i.test(error?.message || '')) {
    return res.status(503).json({
      error: {
        code: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication is not configured for this environment.',
        requestId: req.requestId,
      },
    });
  }

  if (
    error?.name === 'MongooseError'
    || error?.name === 'MongoNetworkError'
    || error?.name === 'MongoServerSelectionError'
    || /buffering timed out|Client must be connected/i.test(error?.message || '')
  ) {
    console.warn('[TalentBridge] Database offline — request could not be completed');
    return res.status(503).json({
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database is temporarily unavailable. Configure MONGODB_URI to enable persistence.',
        requestId: req.requestId,
      },
    });
  }

  // Do not log request bodies, tokens, profile content or connection strings.
  console.error(
    JSON.stringify({
      level: 'error',
      requestId: req.requestId,
      name: error?.name || 'Error',
      message: error?.message || 'Unknown error',
      code: error?.code,
      codeName: error?.codeName,
      stack: error?.stack,
    }),
  );

  return res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Try again shortly.',
      requestId: req.requestId,
    },
  });
}