import { ApiError } from '../api/client';

export interface FormError {
  message: string;
  fields: Record<string, string>;
}

/** Splits an API error into a general message and per-field messages for a form. */
export function toFormError(error: unknown): FormError {
  if (error instanceof ApiError) {
    const fields = Object.fromEntries(error.details.map((d) => [d.field, d.message]));
    return { message: error.message, fields };
  }
  return { message: 'Something went wrong. Please try again.', fields: {} };
}
