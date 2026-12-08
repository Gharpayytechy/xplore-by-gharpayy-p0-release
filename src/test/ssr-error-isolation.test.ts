import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "@/server";
import { startInstance } from "@/start";

const upstreamFetch = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start/server-entry", () => ({ default: { fetch: upstreamFetch } }));

const origin = "https://example.test";
const request = (path: string) => new Request(new URL(path, origin));
const fetchPage = (path: string) => worker.fetch(request(path), {}, {});
const log = () => vi.spyOn(console, "error").mockImplementation(() => {});

beforeEach(() => upstreamFetch.mockReset());
afterEach(() => vi.restoreAllMocks());

describe("SSR errors", () => {
  it("correlates overlapping failures with their own requests and leaves no stale error", async () => {
    const logs = log();
    const firstError = new Error("private first exception");
    const secondError = new Error("private second exception");
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let markFirstStarted!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      markFirstStarted = resolve;
    });
    upstreamFetch.mockImplementationOnce(async () => {
      markFirstStarted();
      await firstGate;
      throw firstError;
    });
    upstreamFetch.mockRejectedValueOnce(secondError);

    const firstPending = fetchPage("/first");
    await firstStarted;
    const second = await fetchPage("/second");
    releaseFirst();
    const first = await firstPending;

    expect(first.status).toBe(500);
    expect(second.status).toBe(500);
    const firstId = first.headers.get("x-request-id");
    const secondId = second.headers.get("x-request-id");
    expect(firstId).toBeTruthy();
    expect(secondId).toBeTruthy();
    expect(firstId).not.toBe(secondId);
    expect(logs.mock.calls).toEqual([
      ["SSR handler threw", { requestId: secondId }, secondError],
      ["SSR handler threw", { requestId: firstId }, firstError],
    ]);
    for (const response of [first, second]) {
      const body = await response.text();
      expect(body).toContain("This page didn't load");
      expect(body).not.toContain("private");
    }

    upstreamFetch.mockReturnValueOnce(
      Response.json({ unhandled: true, message: "HTTPError" }, { status: 500 }),
    );
    const subsequent = await fetchPage("/subsequent");
    const subsequentId = subsequent.headers.get("x-request-id");
    expect(subsequentId).toBeTruthy();
    expect([firstId, secondId]).not.toContain(subsequentId);
    expect(logs.mock.calls).toHaveLength(3);
    expect(logs).toHaveBeenLastCalledWith("SSR returned a generic unhandled error", {
      requestId: subsequentId,
    });
    expect(await subsequent.text()).not.toContain("private");
  });

  it("normalizes the generic h3 JSON failure without logging or returning its body", async () => {
    const logs = log();
    upstreamFetch.mockReturnValueOnce(
      Response.json(
        { unhandled: true, message: "HTTPError", detail: "private upstream detail" },
        { status: 500 },
      ),
    );
    const response = await fetchPage("/generic");
    const body = await response.text();
    expect(response.status).toBe(500);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toContain("This page didn't load");
    expect(body).not.toContain("private upstream detail");
    expect(logs.mock.calls).toEqual([
      [
        "SSR returned a generic unhandled error",
        { requestId: response.headers.get("x-request-id") },
      ],
    ]);
  });

  it("passes ordinary responses and intentional HTTP responses through intact", async () => {
    const logs = log();
    const ordinary = new Response("ordinary", { headers: { "x-test": "original" } });
    const unavailable = Response.json({ message: "Maintenance" }, { status: 503 });
    const intentional = Response.json({ unhandled: false, message: "HTTPError" }, { status: 500 });
    const denied = new Response("Forbidden", { status: 403 });
    upstreamFetch
      .mockReturnValueOnce(ordinary)
      .mockReturnValueOnce(unavailable)
      .mockReturnValueOnce(intentional)
      .mockRejectedValueOnce(denied);
    for (const expected of [ordinary, unavailable, intentional, denied]) {
      expect(await fetchPage("/normal")).toBe(expected);
    }
    expect(await intentional.json()).toEqual({ unhandled: false, message: "HTTPError" });
    expect(logs).not.toHaveBeenCalled();
  });

  it("preserves intentional exceptions in Start middleware and logs its own caught errors", async () => {
    const logs = log();
    const { requestMiddleware } = await startInstance.getOptions();
    const middleware = requestMiddleware?.[0]?.options.server;
    if (!middleware) throw new Error("Start error middleware missing");
    const req = request("/test");
    const base = {
      request: req,
      pathname: "/test",
      handlerType: "router" as const,
      context: undefined,
    };
    const denied = new Response("Forbidden", { status: 403 });
    const typedError = Object.assign(new Error("Intentional error"), { statusCode: 409 });
    for (const intentional of [denied, typedError]) {
      await expect(middleware({ ...base, next: () => Promise.reject(intentional) })).rejects.toBe(
        intentional,
      );
    }
    expect(logs).not.toHaveBeenCalled();

    const error = new Error("private middleware failure");
    const fallBack = await middleware({ ...base, next: () => Promise.reject(error) });
    expect(fallBack).toBeInstanceOf(Response);
    if (!(fallBack instanceof Response)) throw new Error("Expected a fallback response");
    expect(fallBack.status).toBe(500);
    expect(await fallBack.text()).not.toContain(error.message);
    expect(logs).toHaveBeenCalledExactlyOnceWith(
      "Start request middleware caught an exception",
      { requestId: fallBack.headers.get("x-request-id") },
      error,
    );
  });

  it("continues to enforce CSRF on server functions and leaves router requests alone", async () => {
    const { requestMiddleware } = await startInstance.getOptions();
    const middleware = requestMiddleware?.[1]?.options.server;
    if (!middleware) throw new Error("Start CSRF middleware missing");
    const reachedHandler = new Error("Downstream handler reached");
    const check = (site: string, handlerType: "serverFn" | "router") => {
      const pathname = "/test";
      const req = new Request(origin + pathname, {
        method: "POST",
        headers: { "sec-fetch-site": site },
      });
      const next = vi.fn(() => Promise.reject(reachedHandler));
      const result = middleware({ request: req, pathname, context: undefined, handlerType, next });
      return { next, result };
    };

    const crossSite = check("cross-site", "serverFn");
    expect(await crossSite.result).toHaveProperty("status", 403);
    expect(crossSite.next).not.toHaveBeenCalled();

    for (const [site, handler] of [
      ["same-origin", "serverFn"],
      ["cross-site", "router"],
    ] as const) {
      const allowed = check(site, handler);
      await expect(allowed.result).rejects.toBe(reachedHandler);
      expect(allowed.next).toHaveBeenCalledOnce();
    }
  });
});
