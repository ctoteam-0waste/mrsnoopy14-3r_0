import type { NextFunction, Request, Response } from 'express';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { karmaverse, type AuthUser } from './integrations/karmaverse.js';
import { AppError, forbidden, unauthorized } from './lib/errors.js';
import { AuditLog } from './models.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function bearer(req: Request) {
  const h = req.header('authorization') ?? '';
  return h.startsWith('Bearer ') ? h.slice(7) : null;
}

/** Logged-out users can browse (PRD test 16). */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = bearer(req);
  if (token) {
    try {
      req.user = await karmaverse.verifyToken(token);
    } catch {
      /* treat as logged out */
    }
  }
  next();
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = bearer(req);
  if (!token) throw unauthorized();
  req.user = await karmaverse.verifyToken(token);
  next();
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  await requireAuth(req, res, () => undefined);
  if (!req.user?.isAdmin) throw forbidden();
  next();
}

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

export async function audit(req: Request, action: string, entity: string, entityId: string | undefined, before: unknown, after: unknown, reason?: string) {
  await AuditLog.create({ actor: req.user!.id, action, entity, entityId, before, after, reason });
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: 'INVALID_INPUT', message: err.issues[0]?.message ?? 'Check your input.', details: err.issues } });
    return;
  }
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  // Body parser errors: malformed JSON (400) or a body over the size limit (413).
  const e = err as { type?: string; status?: number };
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: 'The request body is not valid JSON.' } });
    return;
  }
  if (e?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'The upload is too large.' } });
    return;
  }
  console.error(req.method, req.path, err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
}
