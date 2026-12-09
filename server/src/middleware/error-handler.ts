import type { ErrorRequestHandler, RequestHandler } from "express";
import { HttpError, sendError } from "../http/responses.ts";

export const notFound: RequestHandler = (_req, res) => {
  sendError(res, "NOT_FOUND");
};

export const handleError: ErrorRequestHandler = (error: unknown, req, res, _next) => {
  if (res.headersSent) {
    // Finish a failed stream without forwarding a potentially sensitive error to Express's logger.
    res.destroy();
    return;
  }

  if (error instanceof HttpError) {
    sendError(res, error.code, error.message);
    return;
  }
  if (process.env.NODE_ENV !== "production") {
    const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error("Unhandled request error", {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      error: detail.replace(/passwordHash|password|tokenDigest|cookie/gi, "[redacted]"),
    });
  }

  const parserError =
    error && typeof error === "object" && "type" in error ? error.type : undefined;
  switch (parserError) {
    case "entity.parse.failed":
    case "request.aborted":
    case "request.size.invalid":
      sendError(res, "INVALID_BODY");
      break;
    case "entity.too.large":
      sendError(res, "BODY_TOO_LARGE");
      break;
    case "encoding.unsupported":
    case "charset.unsupported":
      sendError(res, "UNSUPPORTED_MEDIA_TYPE");
      break;
    default:
      sendError(res, "INTERNAL_ERROR");
  }
};
