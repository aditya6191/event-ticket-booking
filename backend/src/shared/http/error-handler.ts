import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, ServiceBusyError, type ErrorDetail } from '../errors/app-errors.js';

function body(code: string, message: string, details: ErrorDetail[] = []) {
  return { error: { code, message, details } };
}

/** Any request that no route handled. */
export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json(body('NOT_FOUND', `No route for ${req.method} ${req.path}.`));
};

function isJsonParseError(err: unknown): boolean {
  return err instanceof SyntaxError && (err as { type?: unknown }).type === 'entity.parse.failed';
}

/** express.json() rejects bodies over its limit (100 kB by default) with this error type. */
function isBodyTooLarge(err: unknown): boolean {
  return err instanceof Error && (err as { type?: unknown }).type === 'entity.too.large';
}

/**
 * Turns every error into the one JSON shape (architecture §6.2). Errors the API reports on
 * purpose keep their status and code; anything unexpected is logged and hidden behind a 500.
 */
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.status).json(body(err.code, err.message, err.details));
    return;
  }
  if (err instanceof ServiceBusyError) {
    res.status(503).json(body('SERVICE_BUSY', err.message));
    return;
  }
  if (isJsonParseError(err)) {
    res.status(400).json(body('INVALID_JSON', 'The request body is not valid JSON.'));
    return;
  }
  if (isBodyTooLarge(err)) {
    res.status(413).json(body('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
    return;
  }
  console.error(err);
  res.status(500).json(body('INTERNAL_ERROR', 'Something went wrong.'));
};
