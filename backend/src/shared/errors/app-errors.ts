/** One field-level problem, returned in `error.details`. */
export interface ErrorDetail {
  field: string;
  message: string;
}

/**
 * Base class for errors the API reports to clients on purpose. Services throw these; the error
 * middleware turns them into a status code and the standard JSON body (architecture §6.2, §11).
 */
export abstract class AppError extends Error {
  abstract readonly status: number;

  constructor(
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly status = 400;
  constructor(message: string, details: ErrorDetail[] = [], code = 'VALIDATION_ERROR') {
    super(code, message, details);
  }
}

export class UnauthorizedError extends AppError {
  readonly status = 401;
  constructor(message = 'Authentication is required.', code = 'UNAUTHORIZED') {
    super(code, message);
  }
}

export class ForbiddenError extends AppError {
  readonly status = 403;
  constructor(message = 'You are not allowed to do this.', code = 'FORBIDDEN') {
    super(code, message);
  }
}

export class NotFoundError extends AppError {
  readonly status = 404;
  constructor(message: string, code = 'NOT_FOUND') {
    super(code, message);
  }
}

/** The request clashes with existing data, e.g. a duplicate event code (409). */
export class ConflictError extends AppError {
  readonly status = 409;
}

/** Valid input that a business rule rejects, e.g. not enough seats (422). */
export class BusinessRuleError extends AppError {
  readonly status = 422;
}

/**
 * A transaction timed out or gave up waiting for a lock (D29, D29a). Deliberately not an
 * AppError, so it can never be confused with a business-rule failure. Maps to 503.
 */
export class ServiceBusyError extends Error {
  override name = 'ServiceBusyError';
  constructor(options?: { cause?: unknown }) {
    super('The service is busy. Please try again.', options);
  }
}
