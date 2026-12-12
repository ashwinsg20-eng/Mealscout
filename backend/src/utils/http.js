export class ApiError extends Error {
  constructor(status, message, code = undefined, details = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (msg, details) => new ApiError(400, msg, 'BAD_REQUEST', details);
export const unauthorized = (msg = 'Authentication required') => new ApiError(401, msg, 'UNAUTHORIZED');
export const forbidden = (msg = 'Forbidden') => new ApiError(403, msg, 'FORBIDDEN');
export const notFound = (msg = 'Not found') => new ApiError(404, msg, 'NOT_FOUND');

/** Wrap async route handlers so rejections reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function paginate(query, { defaultLimit = 20, maxLimit = 100 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
