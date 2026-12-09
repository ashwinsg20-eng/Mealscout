import { ApiError } from '../utils/http.js';

/**
 * validate({ body, query, params }) with Zod schemas. Parsed (typed, stripped) values replace the input,
 * which blocks mass-assignment of unexpected fields such as `role`.
 */
export const validate = (schemas) => (req, _res, next) => {
  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const r = schemas[part].safeParse(req[part] ?? {});
    if (!r.success) {
      return next(
        new ApiError(400, 'Validation failed', 'VALIDATION', r.error.issues.map((i) => ({ path: [part, ...i.path].join('.'), message: i.message }))),
      );
    }
    if (part === 'query') {
      for (const k of Object.keys(req.query)) delete req.query[k];
      Object.assign(req.query, r.data);
    } else req[part] = r.data;
  }
  next();
};
