import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { RequestHandler } from "express";

export function requestContext(writeLog: (entry: string) => void): RequestHandler {
  return (req, res, next) => {
    const requestId = randomUUID();
    const startedAt = performance.now();

    res.locals.requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    // Log server-generated metadata only. Paths, query strings and headers can contain secrets.
    res.once("close", () => {
      writeLog(
        JSON.stringify({
          event: "http_request",
          requestId,
          method: req.method,
          status: res.headersSent ? res.statusCode : null,
          errorCode: res.locals.errorCode,
          durationMs: Math.round(performance.now() - startedAt),
          completed: res.writableFinished,
        }),
      );
    });

    next();
  };
}
