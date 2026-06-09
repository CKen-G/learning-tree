import type { Request, Response, NextFunction } from 'express';
import type { ApiError } from '../shared/types';

/** A typed error carrying an HTTP status, a stable machine code, and a human message. */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly detail?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/** Express error middleware that serializes errors into the `ApiError` shape (§9, §13). */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    const body: ApiError = { error: { code: err.code, message: err.message, detail: err.detail } };
    res.status(err.status).json(body);
    return;
  }
  const message = err instanceof Error ? err.message : 'Unknown error';
  const body: ApiError = { error: { code: 'INTERNAL', message } };
  res.status(500).json(body);
}
