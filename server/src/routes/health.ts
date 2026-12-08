import { Router } from "express";
import { sendData } from "../http/responses.ts";

export const apiRoutes = Router();

apiRoutes.get("/health", (_req, res) => {
  sendData(res, { status: "ok" });
});

apiRoutes.options("/health", (_req, res) => {
  res.status(204).end();
});
