import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const UNAVAILABLE_MESSAGE = 'The system is temporarily unavailable. Please try again in a few minutes.';
const UNEXPECTED_MESSAGE = 'An unexpected system error occurred. Please try again or contact support.';

/** Database unreachable, overloaded or too slow. Prisma passes connection pool errors on without a code, so those go by text. */
const isDatabaseUnavailable = (err) =>
  err.name === 'PrismaClientInitializationError' ||
  /^(P1\d{3}|P2024|P2028|P2037)$/.test(err.code) ||
  /timeout exceeded when trying to connect|Connection terminated/.test(err.message);

export const errorHandler = (err, req, res, _next) => {
  const status = err.statusCode || err.status || 500;

  // Always log full technical stack trace to server console for developers
  if (status >= 500 || err.code?.startsWith?.('P') || err.name?.includes?.('Prisma')) {
    console.error(`[Server Error] ${req.method} ${req.originalUrl}:`, err);
  }

  if (isDatabaseUnavailable(err)) {
    return res.status(503).json({ success: false, status: 503, message: UNAVAILABLE_MESSAGE });
  }

  // P2002: Unique constraint failed
  if (err.code === 'P2002') {
    return res.status(409).json({ success: false, status: 409, message: 'A record with this identifier already exists.' });
  }

  // P2003: Foreign key constraint failed
  if (err.code === 'P2003') {
    return res.status(400).json({
      success: false,
      status: 400,
      message: 'Operation failed: A referenced user, department, or record does not exist in this company.'
    });
  }

  // P2025: Record not found
  if (err.code === 'P2025') {
    return res.status(404).json({ success: false, status: 404, message: 'The requested record was not found.' });
  }

  // Generic Prisma database errors: strip raw SQL, schema, and invocation dumps
  if (err.name?.includes('Prisma') || (typeof err.code === 'string' && err.code.startsWith('P'))) {
    return res.status(400).json({
      success: false,
      status: 400,
      message: UNEXPECTED_MESSAGE
    });
  }

  // Multer file upload errors
  if (err instanceof multer.MulterError || err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE'
      ? 'File too large. Maximum size is 15MB.'
      : (err.message || 'File upload error');
    return res.status(400).json({ success: false, status: 400, message: msg, error: msg });
  }

  // Only messages meant for the user are shown: our own (ApiError) and those Express marks as safe, such as an
  // oversized request. Anything else is unplanned, and its text is technical.
  const isAppError = err instanceof ApiError;
  const message = isAppError || err.expose ? err.message : UNEXPECTED_MESSAGE;

  res.status(status).json({
    success: false,
    status,
    message,
    errors: isAppError ? err.errors : []
  });
};
