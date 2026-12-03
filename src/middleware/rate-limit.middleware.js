import { rateLimit } from 'express-rate-limit';

/**
 * General limiter for /api: 100 requests per IP per minute (SPEC-000 §4.8).
 * The login limiter lives with its route, in auth.routes.js.
 */
export function createApiLimiter({ windowMs = 60 * 1000, limit = 100 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Demasiadas solicitudes. Inténtelo de nuevo más tarde.' },
      }),
  });
}

/**
 * HU-008: digitalization limiter, 10 requests per IP per 15 minutes (SPEC-003).
 * It runs after the session check, so only administrators spend the allowance.
 */
export function createOcrLimiter({ windowMs = 15 * 60 * 1000, limit = 10 } = {}) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Demasiados intentos de digitalización. Espere unos minutos.' },
      }),
  });
}
