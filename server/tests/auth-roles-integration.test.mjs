// Role-claimed sign-in: "Sign in as" must match the stored role and the portal; it grants nothing. on an isolated, randomly named database on the Xplore replica
// set. Synthetic fixtures live only in that throwaway database; xplore_dev is never touched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import mongoose from "mongoose";
import { createApp } from "../dist/app.js";
import { createAuthRouter } from "../dist/auth/routes.js";
import { secret } from "../dist/auth/security.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";
import { dropTemporaryDatabase } from "./temporary-database.mjs";

const day = (offset, from = new Date(Date.now() + 330 * 60_000)) => {
  const d = new Date(`${from.toISOString().slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const nightsOf = (from, to) => {
  const out = [];
  for (
    let d = new Date(`${from}T00:00:00Z`);
    d < new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  )
    out.push(d.toISOString().slice(0, 10));
  return out;
};

test(
  "sign-in role claims are verified for all six roles without leaking account details",
  { skip: process.env.XPLORE_AUTH_INTEGRATION !== "1", timeout: 180_000 },
  async (t) => {
    const uri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
    const dbName = "xplore_auth_test_" + randomBytes(5).toString("hex");
    // Runs even when the test fails, and only for this run's own database.
    t.after(() => dropTemporaryDatabase(uri, dbName));
    const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB_NAME: dbName, NODE_ENV: "test" };
    const cli = (args, input) =>
      spawnSync(process.execPath, ["dist/auth/local-admin.js", ...args], {
        cwd: new URL("../", import.meta.url),
        env,
        input,
        encoding: "utf8",
        timeout: 15_000,
      });
    const adminEmail = "admin@example.test";
    const adminPassword = secret();
    assert.equal(cli(["provision"]).status, 0);
    assert.equal(
      cli(["bootstrap", adminEmail, "Synthetic Admin", "9000000000"], adminPassword).status,
      0,
    );
    const connection = await mongoose
      .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
      .asPromise();
    const origin = "http://localhost:8080";
    const origins = new Set([origin]);
    // Each app instance has its own login rate limiter (20 attempts); the matrix below needs more,
    // so batches run on fresh instances over the same temporary database and sessions.
    const servers = [];
    let base;
    async function fresh() {
      const server = createServer(
        createApp(
          origins,
          () => {},
          () => false,
          createAuthRouter(() => connection, loadSchemaManifest(), origins),
        ),
      );
      servers.push(server);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      base = `http://127.0.0.1:${server.address().port}/api/v1`;
    }
    try {
      await fresh();
      const raw = (path, { method = "GET", body, cookie, csrf = true } = {}) =>
        fetch(base + path, {
          method,
          headers: {
            Origin: origin,
            ...(csrf && { "X-Xplore-CSRF": "1" }),
            ...(cookie && { Cookie: cookie }),
            ...(body && { "Content-Type": "application/json" }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
      async function call(path, status, options = {}) {
        const response = await raw(path, options);
        const text = await response.text();
        assert.equal(
          response.status,
          status,
          `${options.method ?? "GET"} ${path}: ${response.status} instead of ${status} ${text.slice(0, 300)}`,
        );
        const cookie = response.headers.get("set-cookie")?.split(";")[0];
        return {
          data:
            text && response.headers.get("content-type")?.includes("json")
              ? JSON.parse(text).data
              : text,
          cookie,
          response,
        };
      }
      const login = async (email, password) =>
        (
          await call("/auth/company/login", 200, {
            method: "POST",
            body: {
              email,
              password,
              role:
                (await connection.db.collection("users").findOne({ email }))?.role ?? "Customer",
            },
          })
        ).cookie;
      const signIn = (portal, email, password, role, status = 200) =>
        call(`/auth/${portal}/login`, status, { method: "POST", body: { email, password, role } });
      const admin = await login(adminEmail, adminPassword);
      const as = (cookie) => ({
        get: (p, s = 200) => call(p, s, { cookie }).then((r) => r.data),
        post: (p, body, s = 200) =>
          call(p, s, { method: "POST", body, cookie }).then((r) => r.data),
        patch: (p, body, s = 200) =>
          call(p, s, { method: "PATCH", body, cookie }).then((r) => r.data),
      });
      const A = as(admin);
      async function staff(role, email) {
        const created = await A.post("/staff/users", {
          email,
          displayName: `Synthetic ${role}`,
          mobile:
            role === "Manager" ? "9000000003" : role === "Operator" ? "9000000004" : "9000000005",
          role,
        });
        const temporary = await login(email, created.temporaryPassword);
        const permanent = secret();
        const changed = await call("/auth/company/password", 200, {
          method: "POST",
          cookie: temporary,
          body: { password: permanent, confirmPassword: permanent },
        });
        return Object.assign(as(changed.cookie), { id: created.user.id });
      }

      const roles = [
        "Customer",
        "Property Owner",
        "Super Admin",
        "Operator",
        "Manager",
        "Reviewer",
      ];
      const portalOf = (role) =>
        role === "Customer" || role === "Property Owner" ? "external" : "company";
      const accounts = { "Super Admin": { email: adminEmail, password: adminPassword } };

      // Customer registers itself; the four managed roles are created by the Super Admin with an
      // administrator-set permanent password.
      const customerPassword = secret();
      await call("/auth/register", 200, {
        method: "POST",
        body: {
          displayName: "Synthetic Customer",
          email: "customer@example.test",
          mobile: "+919000000020",
          password: customerPassword,
          confirmPassword: customerPassword,
        },
      });
      accounts.Customer = { email: "customer@example.test", password: customerPassword };
      let n = 21;
      for (const role of ["Property Owner", "Operator", "Manager", "Reviewer"]) {
        await fresh();
        const email = role.toLowerCase().replaceAll(" ", ".") + "@example.test";
        const password = secret();
        const created = await A.post("/staff/users", {
          email,
          displayName: `Synthetic ${role}`,
          mobile: `90000000${n++}`,
          role,
          password,
          confirmPassword: password,
        });
        assert.equal(created.temporaryPassword, undefined);
        const portal = portalOf(role);
        await signIn(portal, email, password, role === "Operator" ? "Manager" : "Operator", 401);
        await signIn(portal === "company" ? "external" : "company", email, password, role, 401);
        const first = await signIn(portal, email, password, role);
        assert.equal(first.data.mustChangePassword, false, "no first-login change");
        const other = secret();
        await call(`/auth/${portal}/password`, 403, {
          method: "POST",
          cookie: first.cookie,
          body: { currentPassword: password, password: other, confirmPassword: other },
        });
        accounts[role] = { email, password };
      }

      const failures = [];
      for (const role of roles) {
        await fresh();
        const { email, password } = accounts[role];
        const portal = portalOf(role);
        // Correct claim on the correct portal succeeds and the session persists.
        const ok = await signIn(portal, email, password, role);
        assert.equal(ok.data.user.role, role);
        const session = await call(`/auth/${portal}/session`, 200, { cookie: ok.cookie });
        assert.equal(session.data.user.role, role);
        assert.equal(
          (await call(`/auth/${portal}/session`, 200, { cookie: ok.cookie })).data.user.email,
          email,
        );
        // Every other claim is rejected, on either portal.
        for (const claim of roles.filter((r) => r !== role))
          for (const p of ["company", "external"]) {
            const r = await raw(`/auth/${p}/login`, {
              method: "POST",
              body: { email, password, role: claim },
            });
            failures.push([r.status, await r.text(), r.headers.get("set-cookie")]);
          }
        // The correct claim on the other portal is a wrong-portal attempt.
        const other = portal === "company" ? "external" : "company";
        const wrongPortal = await raw(`/auth/${other}/login`, {
          method: "POST",
          body: { email, password, role },
        });
        failures.push([
          wrongPortal.status,
          await wrongPortal.text(),
          wrongPortal.headers.get("set-cookie"),
        ]);
        // A claim is mandatory.
        await call(`/auth/${portal}/login`, 400, { method: "POST", body: { email, password } });
        await call(`/auth/${portal}/login`, 400, {
          method: "POST",
          body: { email, password, role: "Admin" },
        });
        // Logging out ends the session.
        await call(`/auth/${portal}/logout`, 204, { method: "POST", cookie: ok.cookie });
        await call(`/auth/${portal}/session`, 401, { cookie: ok.cookie });
      }
      // All rejections look identical to an unknown account: same status, body and no cookie.
      await fresh();
      const unknown = await raw("/auth/company/login", {
        method: "POST",
        body: { email: "nobody@example.test", password: "x".repeat(16), role: "Operator" },
      });
      const unknownBody = (await unknown.text()).replace(/"requestId":"[^"]*"/, "");
      for (const [status, text, cookie] of failures) {
        assert.equal(status, 401);
        assert.equal(cookie, null);
        assert.equal(text.replace(/"requestId":"[^"]*"/, ""), unknownBody);
      }
      assert.equal(failures.length, roles.length * 11);

      // Permissions come from the stored role, never the claim: an owner session holds none and
      // cannot reach staff APIs; staff cookies cannot read the owner workspace API.
      const owner = await signIn(
        "external",
        accounts["Property Owner"].email,
        accounts["Property Owner"].password,
        "Property Owner",
      );
      assert.deepEqual(
        (await call("/auth/external/session", 200, { cookie: owner.cookie })).data.permissions,
        [],
      );
      await call("/staff/users", 401, { cookie: owner.cookie });
      await call("/staff/properties", 401, { cookie: owner.cookie });
      await call("/ownerships", 401, { cookie: owner.cookie });
      assert.deepEqual(
        (await call("/owner/properties", 200, { cookie: owner.cookie })).data.properties,
        [],
      );
      const customer = await signIn(
        "external",
        accounts.Customer.email,
        accounts.Customer.password,
        "Customer",
      );
      await call("/owner/properties", 403, { cookie: customer.cookie });
      const operator = await signIn(
        "company",
        accounts.Operator.email,
        accounts.Operator.password,
        "Operator",
      );
      await call("/owner/properties", 401, { cookie: operator.cookie });
      await call("/staff/users", 403, { cookie: operator.cookie });

      // Deactivation revokes live sessions and blocks sign-in with the right claim.
      const target = (await call("/staff/users?search=operator", 200, { cookie: admin })).data
        .users[0];
      await call(`/staff/users/${target.id}/deactivate`, 200, { method: "POST", cookie: admin });
      await call("/auth/company/session", 401, { cookie: operator.cookie });
      await signIn("company", accounts.Operator.email, accounts.Operator.password, "Operator", 401);
    } finally {
      await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
      await connection.destroy();
    }
  },
);
