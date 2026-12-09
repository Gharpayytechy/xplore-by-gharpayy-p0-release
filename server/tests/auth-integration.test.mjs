import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import mongoose from "mongoose";
import { createApp } from "../dist/app.js";
import { createAuthRouter } from "../dist/auth/routes.js";
import { hashPassword, secret } from "../dist/auth/security.js";
import { permissionsFor } from "../dist/auth/policy.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";
import { dropTemporaryDatabase } from "./temporary-database.mjs";

test(
  "Phase 4 auth lifecycle on the isolated Xplore replica set",
  {
    skip: process.env.XPLORE_AUTH_INTEGRATION !== "1",
  },
  async (t) => {
    const uri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
    const dbName = "xplore_auth_test_" + randomBytes(5).toString("hex");
    // Runs even when the test fails, and only for this run's own database.
    t.after(() => dropTemporaryDatabase(uri, dbName));
    const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB_NAME: dbName, NODE_ENV: "test" };
    const adminEmail = "admin@example.test";
    const adminPassword = secret();
    const cli = (args, input) =>
      spawnSync(process.execPath, ["dist/auth/local-admin.js", ...args], {
        cwd: new URL("../", import.meta.url),
        env,
        input,
        encoding: "utf8",
        timeout: 15_000,
      });
    const provision = cli(["provision"]);
    assert.equal(provision.status, 0, provision.stderr);
    const bootstrap = cli(
      ["bootstrap", adminEmail, "Synthetic Admin", "9000000000"],
      adminPassword,
    );
    assert.equal(bootstrap.status, 0, bootstrap.stderr);
    assert.equal(
      cli(["bootstrap", adminEmail, "Duplicate Admin", "9000000000"], adminPassword).status,
      1,
    );

    const connection = await mongoose
      .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
      .asPromise();
    const origin = "http://localhost:8080";
    const origins = new Set([origin]);
    const createTestApp = (connection) =>
      createApp(
        origins,
        () => {},
        () => false,
        createAuthRouter(() => connection, loadSchemaManifest(), origins),
      );
    const server = createServer(createTestApp(connection));
    let rbacConnection;
    let rbacServer;
    let legacyServer;
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      let base = `http://127.0.0.1:${server.address().port}/api/v1`;
      async function request(
        path,
        status,
        { method = "GET", body, cookie, csrf = true, headers = {} } = {},
      ) {
        const response = await fetch(base + path, {
          method,
          headers: {
            Origin: origin,
            ...headers,
            ...(csrf && { "X-Xplore-CSRF": "1" }),
            ...(cookie && { Cookie: cookie }),
            ...(body && { "Content-Type": "application/json" }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
        const text = await response.text();
        assert.equal(
          response.status,
          status,
          `${method} ${path}: ${response.status} instead of ${status}`,
        );
        assert.doesNotMatch(text, /passwordHash|tokenDigest|MongoServerError/);
        const rawCookie = response.headers.get("set-cookie");
        if (rawCookie) assert.match(rawCookie, /HttpOnly/);
        return { data: text ? JSON.parse(text).data : undefined, cookie: rawCookie?.split(";")[0] };
      }
      // Sends the account's stored role as the "Sign in as" claim (role checks are tested separately).
      const login = async (portal, email, password, status = 200) =>
        request(`/auth/${portal}/login`, status, {
          method: "POST",
          body: {
            email,
            password,
            role: (await connection.db.collection("users").findOne({ email }))?.role ?? "Customer",
          },
        });
      const customerEmail = "customer@example.test";
      const customerPassword = secret();
      const profile = {
        email: customerEmail,
        displayName: "Synthetic Customer",
        mobile: "9000000001",
      };
      const registration = {
        ...profile,
        password: customerPassword,
        confirmPassword: customerPassword,
      };
      await request("/auth/register", 403, { method: "POST", body: registration, csrf: false });
      await request("/auth/register", 400, {
        method: "POST",
        body: { ...registration, role: "Super Admin" },
      });
      await request("/auth/register", 200, { method: "POST", body: registration });
      await request("/auth/register", 409, {
        method: "POST",
        body: { ...registration, email: customerEmail.toUpperCase() },
      });
      await login("company", customerEmail, customerPassword, 401);
      await login("external", customerEmail, "bad password", 401);
      const customer = await login("external", customerEmail, customerPassword);
      assert.equal(customer.data.user.emailVerified, false);
      await request("/staff/users", 401, { cookie: customer.cookie });

      await login("external", adminEmail, adminPassword, 401);
      const admin = await login("company", adminEmail, adminPassword);
      const staffEmail = "staff@example.test";
      const initialPassword = secret();
      const staff = {
        email: staffEmail,
        displayName: "Synthetic Staff",
        mobile: "9000000002",
        role: "Staff",
        password: initialPassword,
        confirmPassword: initialPassword,
      };
      // The Super Admin's password must be at least 12 characters and confirmed.
      await request("/staff/users", 400, {
        method: "POST",
        cookie: admin.cookie,
        body: { ...staff, password: "short-pass", confirmPassword: "short-pass" },
      });
      await request("/staff/users", 400, {
        method: "POST",
        cookie: admin.cookie,
        body: { ...staff, confirmPassword: initialPassword + "x" },
      });
      const { password: _p, confirmPassword: _c, ...withoutPassword } = staff;
      await request("/staff/users", 400, {
        method: "POST",
        cookie: admin.cookie,
        body: withoutPassword,
      });
      // Only one Super Admin; retired role values are rejected.
      for (const role of ["Super Admin", "Operator", "Manager", "Reviewer"])
        await request("/staff/users", 400, {
          method: "POST",
          cookie: admin.cookie,
          body: { ...staff, role },
        });
      const created = await request("/staff/users", 200, {
        method: "POST",
        cookie: admin.cookie,
        body: staff,
      });
      const target = `/staff/users/${created.data.user.id}`;
      // No temporary password is generated, returned or stored, and no plaintext is persisted.
      assert.equal(created.data.temporaryPassword, undefined);
      assert.ok(!JSON.stringify(created.data).includes(initialPassword));
      const stored = await connection.db.collection("users").findOne({ email: staffEmail });
      assert.equal(stored.credentialState, "Permanent");
      assert.equal(stored.temporaryPasswordExpiresAt, undefined);
      assert.match(stored.passwordHash, /^\$argon2id\$/);
      assert.ok(stored.passwordChangedAt instanceof Date);
      const audits = JSON.stringify(
        await connection.db.collection("audit_events").find().toArray(),
      );
      assert.ok(!audits.includes(initialPassword), "audit log never holds a plaintext password");
      // The account signs in directly with full access; no first-login change.
      const changed = await login("company", staffEmail, initialPassword);
      assert.equal(changed.data.mustChangePassword, false);
      const permanent = initialPassword;
      await request("/staff/users", 403, { cookie: changed.cookie });
      // Managed roles cannot change their own password.
      const replacement = secret();
      await request("/auth/company/password", 403, {
        method: "POST",
        cookie: changed.cookie,
        body: { currentPassword: permanent, password: replacement, confirmPassword: replacement },
      });
      await login("company", staffEmail, permanent);
      await request("/staff/users?role=Operator", 400, { cookie: admin.cookie });
      const list = await request("/staff/users?role=Staff&search=synthetic", 200, {
        cookie: admin.cookie,
      });
      assert.equal(list.data.users.length, 1);
      // A role change revokes live sessions.
      await request(target, 200, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { role: "Property Owner" },
      });
      await request("/auth/company/session", 401, { cookie: changed.cookie });
      await login("company", staffEmail, permanent, 401);
      await request(target, 400, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { role: "Manager" },
      });
      await request(target, 200, {
        method: "PATCH",
        cookie: admin.cookie,
        body: { role: "Staff" },
      });
      const revoked = await login("company", staffEmail, permanent);
      await request(target + "/revoke", 200, { method: "POST", cookie: admin.cookie });
      await request("/auth/company/session", 401, { cookie: revoked.cookie });
      const reviewer = await login("company", staffEmail, permanent);
      await request(target + "/deactivate", 200, { method: "POST", cookie: admin.cookie });
      await request("/auth/company/session", 401, { cookie: reviewer.cookie });
      await request(target + "/activate", 200, { method: "POST", cookie: admin.cookie });
      // Set New Password: Super Admin only, validated, revokes sessions, never echoes the password.
      const beforeReset = await login("company", staffEmail, permanent);
      await request(target + "/reset", 400, { method: "POST", cookie: admin.cookie });
      await request(target + "/reset", 400, {
        method: "POST",
        cookie: admin.cookie,
        body: { password: "too-short", confirmPassword: "too-short" },
      });
      const chosen = secret();
      await request(target + "/reset", 400, {
        method: "POST",
        cookie: admin.cookie,
        body: { password: chosen, confirmPassword: chosen + "x" },
      });
      await request(target + "/reset", 403, {
        method: "POST",
        cookie: beforeReset.cookie,
        body: { password: chosen, confirmPassword: chosen },
      });
      const reset = await request(target + "/reset", 200, {
        method: "POST",
        cookie: admin.cookie,
        body: { password: chosen, confirmPassword: chosen },
      });
      assert.equal(reset.data.temporaryPassword, undefined);
      assert.ok(!JSON.stringify(reset.data).includes(chosen));
      await request("/auth/company/session", 401, { cookie: beforeReset.cookie });
      await login("company", staffEmail, permanent, 401);
      const afterReset = await login("company", staffEmail, chosen);
      assert.equal(afterReset.data.mustChangePassword, false);
      assert.equal(
        (await connection.db.collection("users").findOne({ email: staffEmail })).credentialState,
        "Permanent",
      );

      // Legacy temporary credentials (issued before this change) still work exactly once, are
      // never rewritten silently, and expire; Set New Password replaces them. A separate app
      // instance gives this section its own login rate-limit budget (same temporary database).
      legacyServer = createServer(createTestApp(connection));
      legacyServer.listen(0, "127.0.0.1");
      await once(legacyServer, "listening");
      base = `http://127.0.0.1:${legacyServer.address().port}/api/v1`;
      const legacyTemp = secret();
      const legacy = (extra) =>
        connection.db.collection("users").updateOne(
          { email: staffEmail },
          {
            $set: {
              passwordHash: legacyTemp,
              credentialState: "Temporary",
              temporaryPasswordExpiresAt: new Date(Date.now() + 3_600_000),
              ...extra,
            },
          },
        );
      await legacy({ passwordHash: await hashPassword(legacyTemp) });
      const legacySession = await login("company", staffEmail, legacyTemp);
      assert.equal(legacySession.data.mustChangePassword, true);
      await login("company", staffEmail, legacyTemp, 401);
      const legacyFinal = secret();
      await request("/auth/company/password", 200, {
        method: "POST",
        cookie: legacySession.cookie,
        body: { password: legacyFinal, confirmPassword: legacyFinal },
      });
      await login("company", staffEmail, legacyFinal);
      await legacy({
        passwordHash: await hashPassword(legacyTemp),
        temporaryPasswordExpiresAt: new Date(0),
      });
      await login("company", staffEmail, legacyTemp, 401);
      const restored = secret();
      await request(target + "/reset", 200, {
        method: "POST",
        cookie: admin.cookie,
        body: { password: restored, confirmPassword: restored },
      });
      const cleared = await connection.db.collection("users").findOne({ email: staffEmail });
      assert.equal(cleared.credentialState, "Permanent");
      assert.equal(cleared.temporaryPasswordExpiresAt, undefined);
      await login("company", staffEmail, restored);
      await connection.db
        .collection("sessions")
        .updateOne({ portal: "External" }, { $set: { expiresAt: new Date(0) } });
      await request("/auth/external/session", 401, { cookie: customer.cookie });
      await request("/auth/company/logout", 204, { method: "POST", cookie: admin.cookie });
      await request("/auth/company/session", 401, { cookie: admin.cookie });

      const sessionBeforeRecovery = await login("company", adminEmail, adminPassword);
      const recoveredPassword = secret();
      const recovery = cli(["recover", adminEmail], recoveredPassword);
      assert.equal(recovery.status, 0, recovery.stderr);
      await request("/auth/company/session", 401, { cookie: sessionBeforeRecovery.cookie });
      await login("company", adminEmail, adminPassword, 401);
      await login("company", adminEmail, recoveredPassword);

      // Run the role matrix against a fresh app instance with its own rate limiter.
      rbacConnection = await mongoose
        .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
        .asPromise();
      rbacServer = createServer(createTestApp(rbacConnection));
      rbacServer.listen(0, "127.0.0.1");
      await once(rbacServer, "listening");
      base = `http://127.0.0.1:${rbacServer.address().port}/api/v1`;
      const superAdmin = await login("company", adminEmail, recoveredPassword);
      const adminSession = await request("/auth/company/session", 200, {
        cookie: superAdmin.cookie,
      });
      assert.ok(adminSession.data.permissions.includes("accounts.create"));
      await request("/staff/users", 401);
      await request("/staff/users", 401, { method: "POST", body: staff });
      await request(`/staff/users/${superAdmin.data.user.id}/deactivate`, 403, {
        method: "POST",
        cookie: superAdmin.cookie,
      });
      await request(`/staff/users/${customer.data.user.id}`, 403, {
        method: "PATCH",
        cookie: superAdmin.cookie,
        body: { role: "Staff" },
      });
      await request(target, 400, {
        method: "PATCH",
        cookie: superAdmin.cookie,
        body: { role: "Super Admin" },
      });
      await request(target, 400, {
        method: "PATCH",
        cookie: superAdmin.cookie,
        body: { emailVerified: true },
      });

      const externalCustomer = await login("external", customerEmail, customerPassword);
      assert.deepEqual(
        (await request("/auth/external/session", 200, { cookie: externalCustomer.cookie })).data
          .permissions,
        // Customers may only create and read their own enquiries (approved enquiry phase).
        ["enquiries.create", "enquiries.view"],
      );
      await request("/staff/users", 401, {
        method: "POST",
        body: staff,
        cookie: externalCustomer.cookie,
        headers: { "X-Role": "Super Admin" },
      });

      for (const role of ["Property Owner", "Staff"]) {
        const email = role.toLowerCase().replaceAll(" ", "-") + "-rbac@example.test";
        const portal = role === "Property Owner" ? "external" : "company";
        const otherPortal = portal === "external" ? "company" : "external";
        const account = await request("/staff/users", 200, {
          method: "POST",
          cookie: superAdmin.cookie,
          body: { ...staff, role, email },
        });
        await login(otherPortal, email, initialPassword, 401);
        const full = await login(portal, email, initialPassword);
        assert.equal(full.data.mustChangePassword, false);
        // No managed role may change its own password.
        const own = secret();
        await request(`/auth/${portal}/password`, 403, {
          method: "POST",
          cookie: full.cookie,
          body: { currentPassword: initialPassword, password: own, confirmPassword: own },
        });
        assert.deepEqual(
          (
            await request(`/auth/${portal}/session`, 200, {
              cookie: full.cookie,
            })
          ).data.permissions,
          [...permissionsFor(role, portal === "company" ? "Company" : "External", "Full")],
        );
        await request(`/auth/${otherPortal}/session`, 401, {
          cookie: full.cookie.replace(`xplore_${portal}=`, `xplore_${otherPortal}=`),
        });
        const status = portal === "company" ? 403 : 401;
        const bypass = { cookie: full.cookie, headers: { "X-Role": "Super Admin" } };
        await request("/staff/users", status, bypass);
        await request("/staff/users", status, { ...bypass, method: "POST", body: staff });
        await request(`/staff/users/${account.data.user.id}`, status, {
          ...bypass,
          method: "PATCH",
          body: { role: "Super Admin" },
        });
        for (const action of ["reset", "activate", "deactivate", "revoke"]) {
          await request(`${target}/${action}`, status, { ...bypass, method: "POST" });
        }
      }
      const denied = await connection.db.collection("audit_events").findOne({
        action: "authorization.denied",
        outcome: "Denied",
        "change.fields": "accounts.create",
      });
      assert.ok(denied?.actorUserId && denied.requestId);
      assert.deepEqual(Object.keys(denied).sort(), [
        "_id",
        "action",
        "actorUserId",
        "change",
        "createdAt",
        "outcome",
        "requestId",
      ]);
      const live = await connection.db.listCollections().toArray();
      // Provisioning creates exactly the 17 canonical collections.
      assert.deepEqual(
        live.map(({ name }) => name).sort(),
        Object.keys(loadSchemaManifest().collections).sort(),
      );
      assert.equal(live.length, 17);
      assert.ok(
        live.every(
          ({ options }) => options?.validator?.$jsonSchema?.additionalProperties === false,
        ),
      );
      assert.equal(
        await connection.db.collection("users").countDocuments({ role: "Super Admin" }),
        1,
      );
      assert.ok((await connection.db.collection("audit_events").countDocuments()) >= 9);
      await assert.rejects(
        connection.db
          .collection("users")
          .updateOne({ email: staffEmail }, { $set: { unexpected: true } }),
        (error) => error.code === 121,
      );
    } finally {
      await Promise.all(
        [server, rbacServer, legacyServer]
          .filter(Boolean)
          .map((instance) => new Promise((resolve) => instance.close(resolve))),
      );
      await Promise.all([connection.destroy(), rbacConnection?.destroy()]);
    }
  },
);
