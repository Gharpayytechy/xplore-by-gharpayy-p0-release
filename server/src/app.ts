import cors from "cors";
import express, { type Router } from "express";
import helmet from "helmet";
import { HttpError } from "./http/responses.ts";
import { handleError, notFound } from "./middleware/error-handler.ts";
import { requestContext } from "./middleware/request-context.ts";
import { createHealthRouter } from "./routes/health.ts";

export function createApp(
  allowedOrigins: ReadonlySet<string>,
  writeLog: (entry: string) => void = console.info,
  isDatabaseReady: () => boolean | Promise<boolean> = () => false,
  auth?: Router,
) {
  const app = express();

  app.disable("x-powered-by");
  app.use(requestContext(writeLog));
  app.use(helmet());
  app.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, false);
        } else if (allowedOrigins.has(origin)) {
          callback(null, true);
        } else {
          callback(new HttpError("ORIGIN_NOT_ALLOWED"));
        }
      },
      methods: ["GET", "HEAD", "OPTIONS", "POST", "PATCH"],
      credentials: true,
      allowedHeaders: ["Content-Type", "X-Xplore-CSRF"],
      exposedHeaders: ["X-Request-Id", "Content-Disposition"],
      preflightContinue: true,
    }),
  );

  app.use((req, _res, next) => {
    if (
      !/^\/api\/v1\/staff\/properties\/[a-f0-9]{24}\/photos$/.test(req.path) &&
      req.is("application/json") === false &&
      req.get("content-length") !== "0"
    ) {
      next(new HttpError("UNSUPPORTED_MEDIA_TYPE"));
      return;
    }
    next();
  });
  app.use(express.json({ limit: 100 * 1024, inflate: false }));
  app.use("/api/v1", createHealthRouter(isDatabaseReady));
  if (auth) app.use("/api/v1", auth);
  app.use(notFound);
  app.use(handleError);

  return app;
}
