import type { Response } from "express";

const errors = {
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

  constructor(code: ErrorCode) {
    super(errors[code][1]);
    this.code = code;
  }
}

export function sendData<T>(res: Response, data: T): void {
  res.status(200).json({ data, requestId: res.locals.requestId });
}

export function sendError(res: Response, code: ErrorCode): void {
  const [status, message] = errors[code];
  res.locals.errorCode = code;
  res.status(status).json({ error: { code, message }, requestId: res.locals.requestId });
}
