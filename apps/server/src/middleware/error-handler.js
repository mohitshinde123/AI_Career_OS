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

  if (
    Number.isInteger(error?.statusCode)
    && error.statusCode >= 400
    && error.statusCode < 500
  ) {
    return res.status(error.statusCode).json({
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