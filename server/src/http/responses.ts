import type { Response } from "express";

const errors = {
  AUTH_REQUIRED: [401, "Authentication failed or session expired."],
  FORBIDDEN: [403, "This action is not allowed."],
  CONFLICT: [409, "The request conflicts with an existing account or change."],
  RATE_LIMITED: [429, "Too many attempts. Try again later."],
  NOT_FOUND: [404, "Route not found."],
  ORIGIN_NOT_ALLOWED: [403, "Origin is not allowed."],
  INVALID_BODY: [400, "Invalid request body."],
  BODY_TOO_LARGE: [413, "Request body is too large."],
  UNSUPPORTED_MEDIA_TYPE: [415, "Unsupported request media type or encoding."],
  SERVICE_UNAVAILABLE: [503, "Database is unavailable."],
  INTERNAL_ERROR: [500, "An unexpected error occurred."],
} as const;

type ErrorCode = keyof typeof errors;

declare module "express-serve-static-core" {
  interface Locals {
    requestId: string;
    errorCode?: ErrorCode;
  }
}

export class HttpError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string = errors[code][1]) {
    super(message);
    this.code = code;
  }
}

/** Integer paise travel as exact decimal strings; JSON has no 64-bit integer type. */
function exactIntegers(_key: string, value: unknown) {
  return typeof value === "bigint" ? value.toString() : value;
}

export function sendData<T>(res: Response, data: T): void {
  res
    .status(200)
    .type("application/json")
    .send(JSON.stringify({ data, requestId: res.locals.requestId }, exactIntegers));
}

export function sendError(res: Response, code: ErrorCode, detail?: string): void {
  const [status, message] = errors[code];
  res.locals.errorCode = code;
  res
    .status(status)
    .json({ error: { code, message: detail ?? message }, requestId: res.locals.requestId });
}
