import assert from "node:assert/strict";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import express from "express";
import { createApp } from "../dist/app.js";
import { readConfig } from "../dist/config/env.js";
import { handleError } from "../dist/middleware/error-handler.js";
import { requestContext } from "../dist/middleware/request-context.js";

const allowed = "http://localhost:8080";
const logs = [];
let ready = false;
const server = createServer(
  createApp(
    readConfig({}).allowedOrigins,
    (line) => logs.push(line),
    () => ready,
  ),
);
let base;

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}

function close(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

before(async () => {
  base = await listen(server);
});

after(() => close(server));

test("the health endpoint reports only API liveness and returns a server-generated request ID", async () => {
  const response = await fetch(`${base}/api/v1/health`, {
    headers: { "X-Request-Id": "untrusted-id" },
  });

  assert.equal(response.status, 200);
  const requestId = response.headers.get("X-Request-Id");
  assert.match(requestId, /^[a-f0-9-]{36}$/);
  assert.deepEqual(await response.json(), { data: { status: "ok" }, requestId });
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("cache-control"), "no-store");

  const next = await fetch(`${base}/api/v1/health`);
  assert.notEqual(next.headers.get("X-Request-Id"), requestId);
  await next.body.cancel();
});

test("readiness tracks the database while liveness remains independent", async () => {
  const path = `${base}/api/v1/health/ready`;
  const unavailable = await fetch(path);
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), {
    error: { code: "SERVICE_UNAVAILABLE", message: "Database is unavailable." },
    requestId: unavailable.headers.get("X-Request-Id"),
  });

  const live = await fetch(`${base}/api/v1/health`);
  assert.equal(live.status, 200);
  await live.body.cancel();

  ready = true;
  try {
    const response = await fetch(path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      data: { status: "ready" },
      requestId: response.headers.get("X-Request-Id"),
    });
  } finally {
    ready = false;
  }
});

test("unknown routes return a standard 404 and logs omit request-controlled secrets", async () => {
  const response = await fetch(`${base}/private-path-value?key=private-query-value`, {
    headers: {
      Authorization: "Bearer private-header-value",
      "X-Request-Id": "private-incoming-id",
    },
  });
  const requestId = response.headers.get("X-Request-Id");

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: "NOT_FOUND", message: "Route not found." },
    requestId,
  });
  const line = logs.find((line) => JSON.parse(line).requestId === requestId);
  assert.ok(line);
  assert.doesNotMatch(line, /private-/);
  assert.equal(JSON.parse(line).status, 404);
  assert.equal(JSON.parse(line).errorCode, "NOT_FOUND");
});

test("CORS allows the configured origin and denies a different origin", async () => {
  const response = await fetch(`${base}/api/v1/health`, { headers: { Origin: allowed } });
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), allowed);
  assert.equal(
    response.headers.get("Access-Control-Expose-Headers"),
    "X-Request-Id,Content-Disposition",
  );
  await response.body.cancel();

  const preflight = await fetch(`${base}/api/v1/health`, {
    method: "OPTIONS",
    headers: { Origin: allowed, "Access-Control-Request-Method": "GET" },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("Access-Control-Allow-Origin"), allowed);
  assert.match(preflight.headers.get("Access-Control-Allow-Methods"), /GET/);

  const denied = await fetch(`${base}/api/v1/health`, {
    headers: { Origin: "https://unapproved.example" },
  });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal((await denied.json()).error.code, "ORIGIN_NOT_ALLOWED");
});

test("invalid, oversized and unsupported payloads use safe error responses", async () => {
  const cases = [
    ["application/json", '{"private-body-value":', 400, "INVALID_BODY"],
    ["application/json", JSON.stringify("x".repeat(100 * 1024)), 413, "BODY_TOO_LARGE"],
    ["text/plain", "private-body-value", 415, "UNSUPPORTED_MEDIA_TYPE"],
  ];
  for (const [contentType, body, status, code] of cases) {
    const response = await fetch(`${base}/api/v1/health`, {
      method: "POST",
      headers: { "Content-Type": contentType },
      body,
    });
    assert.equal(response.status, status);
    const text = await response.text();
    assert.doesNotMatch(text, /private-body-value|SyntaxError|stack/);
    assert.equal(JSON.parse(text).error.code, code);
  }
});

test("unhandled exceptions do not expose messages, stacks, or attached data", async () => {
  const entries = [];
  const app = express();
  app.use(requestContext((line) => entries.push(line)));
  app.get("/failure", () => {
    throw Object.assign(new Error("private-error-message"), { secret: "private-extra" });
  });
  app.use(handleError);
  const failing = createServer(app);
  try {
    const url = await listen(failing);
    const response = await fetch(`${url}/failure`);
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), {
      error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred." },
      requestId: response.headers.get("X-Request-Id"),
    });
    assert.doesNotMatch(entries.join("\n"), /private-|stack/);
    assert.equal(JSON.parse(entries[0]).errorCode, "INTERNAL_ERROR");
  } finally {
    await close(failing);
  }
});

test("environment validation applies safe defaults and respects explicit overrides", () => {
  assert.deepEqual(readConfig({}), {
    host: "127.0.0.1",
    port: 4000,
    allowedOrigins: new Set([allowed]),
  });
  assert.deepEqual(
    readConfig({
      HOST: "::1",
      PORT: "4010",
      CORS_ALLOWED_ORIGINS: " https://example.test , http://localhost:9000 ",
    }),
    {
      host: "::1",
      port: 4010,
      allowedOrigins: new Set(["https://example.test", "http://localhost:9000"]),
    },
  );
  assert.equal(readConfig({ CORS_ALLOWED_ORIGINS: "" }).allowedOrigins.size, 0);
});

test("environment validation rejects unsafe values and reports variable names only", () => {
  for (const [key, invalid] of [
    ["PORT", "private-port-value"],
    ["PORT", "65536"],
    ["PORT", "0"],
    ["HOST", "private-host-value"],
    ["CORS_ALLOWED_ORIGINS", "*"],
    ["CORS_ALLOWED_ORIGINS", "https://example.test/private-path-value"],
    ["CORS_ALLOWED_ORIGINS", "https://user:private-password@example.test"],
  ]) {
    assert.throws(
      () => readConfig({ [key]: invalid }),
      (error) => error.message === `Invalid environment configuration (${key})`,
    );
  }
});
