import { Router } from "express";
import { sendData, sendError } from "../http/responses.ts";

export function createHealthRouter(isDatabaseReady: () => boolean | Promise<boolean>) {
  const router = Router();

  router.get("/health", (_req, res) => {
    sendData(res, { status: "ok" });
  });

  router.get("/health/ready", async (_req, res) => {
    if (!(await isDatabaseReady())) {
      sendError(res, "SERVICE_UNAVAILABLE");
      return;
    }
    sendData(res, { status: "ready" });
  });

  router.options(["/health", "/health/ready"], (_req, res) => {
    res.status(204).end();
  });

  return router;
}
