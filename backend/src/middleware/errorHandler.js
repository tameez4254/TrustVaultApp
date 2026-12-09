const multer = require('multer');

/**
 * Centralized error handler that prevents leaking stack traces, SQL errors,
 * or internal filesystem/storage paths to API consumers.
 */
function errorHandler(err, req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'File exceeds maximum allowed size of 10 MB.' });
    }
    return res.status(400).json({ error: 'File upload error.' });
  }

  const statusCode = err.statusCode || err.status || 500;

  // Handle CORS origin rejection cleanly
  if (err.message === 'Not allowed by CORS') {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }

  if (statusCode >= 500) {
    // Log server-side error safely without exposing sensitive fields to client
    if (process.env.NODE_ENV !== 'test') {
      console.error(`[ERROR] ${req.method} ${req.originalUrl}:`, err.message);
    }
    return res.status(500).json({ error: 'An unexpected internal error occurred.' });
  }

  return res.status(statusCode).json({ error: err.message || 'Request failed.' });
}

module.exports = { errorHandler };
