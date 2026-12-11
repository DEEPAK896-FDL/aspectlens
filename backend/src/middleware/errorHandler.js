const { ZodError } = require('zod');

class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      message: 'Route not found',
      code: 'NOT_FOUND',
    },
  });
}

function errorHandler(err, req, res, _next) {
  console.error(err);

  if (err instanceof ZodError || err.name === 'ZodError') {
    const firstIssue = err.issues && err.issues[0];
    const message = firstIssue
      ? `${firstIssue.path.join('.') || 'input'}: ${firstIssue.message}`
      : 'Validation failed';
    return res.status(400).json({
      error: {
        message,
        code: 'VALIDATION_ERROR',
      },
    });
  }

  if (err.type === 'entity.too.large') {
    return res.status(413).json({
      error: {
        message: 'Request payload too large',
        code: 'PAYLOAD_TOO_LARGE',
      },
    });
  }

  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({
      error: {
        message: 'Malformed JSON body',
        code: 'INVALID_JSON',
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        message: err.message,
        code: err.code,
      },
    });
  }

  const statusCode = Number.isInteger(err.statusCode) && err.statusCode >= 400 && err.statusCode < 500
    ? err.statusCode
    : 500;

  return res.status(statusCode).json({
    error: {
      message: statusCode === 500 ? 'Internal server error' : err.message,
      code: statusCode === 500 ? 'INTERNAL_ERROR' : (err.code || 'BAD_REQUEST'),
    },
  });
}

module.exports = { AppError, notFoundHandler, errorHandler };
