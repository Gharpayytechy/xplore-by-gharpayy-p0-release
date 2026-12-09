import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import mongoose from "mongoose";
import { createApp } from "../dist/app.js";
import { authModels } from "../dist/auth/models.js";
import { createAuthRouter } from "../dist/auth/routes.js";
import { hashPassword, secret, superAdminDetails } from "../dist/auth/security.js";
import { authStorage } from "../dist/auth/storage.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";
import { dropTemporaryDatabase } from "./temporary-database.mjs";
import { z } from "zod";

const manifest = loadSchemaManifest();
const otherRoles = manifest.roles.filter((role) => role !== "Super Admin");

test("manifest and generated validator make mobile conditional on Super Admin only", () => {
  assert.equal(manifest.collections.users.fields.mobile.required, "conditional");
  const users = authStorage(manifest).find((item) => item.name === "users").validator.$jsonSchema;
  assert.ok(!users.required.includes("mobile"));
  assert.equal(users.properties.mobile.pattern, "^\\+[1-9][0-9]{7,14}$");
  assert.deepEqual(users.anyOf, [
    { properties: { role: { bsonType: "string", enum: ["Super Admin"] } } },
    { required: ["mobile"] },
  ]);
});

test("bootstrap input requires name and email, mobile optional but E.164", () => {
  const schema = z.strictObject(superAdminDetails);
  const base = { email: "admin@example.test", displayName: "Admin" };
  assert.ok(schema.safeParse(base).success);
  assert.equal(schema.safeParse({ ...base, mobile: "9000000000" }).data.mobile, "+919000000000");
  assert.ok(!schema.safeParse({ ...base, mobile: "12345" }).success);
  assert.ok(!schema.safeParse({ ...base, mobile: "+0123456789" }).success);
  assert.ok(!schema.safeParse({ email: base.email }).success);
  assert.ok(!schema.safeParse({ displayName: "Admin" }).success);
  assert.ok(!schema.safeParse({ ...base, displayName: "  " }).success);
});

test("Mongoose model requires mobile for every role except Super Admin", async () => {
  const connection = mongoose.createConnection();
  try {
    const { users } = authModels(connection, manifest);
    const base = { email: "x@example.test", displayName: "X", credentialState: "Unset" };
    const mobileError = (doc) => new users(doc).validateSync()?.errors?.mobile;
    assert.equal(mobileError({ ...base, role: "Super Admin" }), undefined);
    for (const role of otherRoles) assert.ok(mobileError({ ...base, role }), role);
    assert.equal(mobileError({ ...base, role: "Customer", mobile: "+919000000000" }), undefined);
  } finally {
    await connection.close();
  }
});

test(
  "Super Admin without mobile on the isolated replica set",
  { skip: process.env.XPLORE_AUTH_INTEGRATION !== "1" },
  async (t) => {
    const uri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
    const dbName = "xplore_auth_test_" + randomBytes(5).toString("hex");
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
    assert.equal(cli(["provision"]).status, 0);
    // Invalid inputs are refused before any write.
    assert.equal(cli(["bootstrap", adminEmail, "Admin", "12345"], adminPassword).status, 1);
    assert.equal(cli(["bootstrap", adminEmail], adminPassword).status, 1);
    assert.equal(cli(["bootstrap", "not-an-email", "Admin"], adminPassword).status, 1);
    assert.equal(cli(["bootstrap", adminEmail, "Admin"], "short").status, 1);
    const created = cli(["bootstrap", adminEmail, "Synthetic Admin"], adminPassword);
    assert.equal(created.status, 0, created.stderr);

    const connection = await mongoose
      .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
      .asPromise();
    const origin = "http://localhost:8080";
    const origins = new Set([origin]);
    const server = createServer(
      createApp(
        origins,
        () => {},
        () => false,
        createAuthRouter(() => connection, manifest, origins),
      ),
    );
    try {
      const raw = connection.db.collection("users");
      const stored = await raw.findOne({ role: "Super Admin" });
      assert.equal(stored.email, adminEmail);
      assert.ok(!("mobile" in stored));

      // The MongoDB validator itself (bypassing Mongoose) enforces the rule.
      const passwordHash = await hashPassword(secret());
      const now = new Date();
      const doc = (role, extra = {}) => ({
        email: `${role.replace(" ", "").toLowerCase()}-${randomBytes(3).toString("hex")}@example.test`,
        displayName: role,
        role,
        status: "Active",
        passwordHash,
        credentialState: "Permanent",
        emailVerified: false,
        revision: 1,
        createdAt: now,
        updatedAt: now,
        ...extra,
      });
      for (const role of otherRoles) {
        await assert.rejects(raw.insertOne(doc(role)), { code: 121 }, role);
        await assert.rejects(raw.insertOne(doc(role, { mobile: "9000000000" })), { code: 121 });
        await raw.insertOne(doc(role, { mobile: "+919000000001" }));
      }
      // A Super Admin mobile, when present, must still be E.164.
      await assert.rejects(raw.updateOne({ role: "Super Admin" }, { $set: { mobile: "12345" } }), {
        code: 121,
      });

      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      const headers = { Origin: origin, "X-Xplore-CSRF": "1", "Content-Type": "application/json" };
      const login = await fetch(base + "/auth/company/login", {
        method: "POST",
        headers,
        body: JSON.stringify({ email: adminEmail, password: adminPassword, role: "Super Admin" }),
      });
      assert.equal(login.status, 200);
      const cookie = login.headers.get("set-cookie").split(";")[0];
      const session = await fetch(base + "/auth/company/session", {
        headers: { ...headers, Cookie: cookie },
      });
      assert.equal(session.status, 200);
      const { data } = await session.json();
      const user = data.user ?? data;
      assert.equal(user.role, "Super Admin");
      assert.ok(!("mobile" in user));

      // Customer registration still requires a mobile.
      const register = (body) =>
        fetch(base + "/auth/register", { method: "POST", headers, body: JSON.stringify(body) });
      const profile = {
        email: "customer@example.test",
        displayName: "Customer",
        password: secret(),
      };
      const missing = await register({ ...profile, confirmPassword: profile.password });
      assert.equal(missing.status, 400);
      const accepted = await register({
        ...profile,
        mobile: "9000000002",
        confirmPassword: profile.password,
      });
      assert.equal(accepted.status, 200);
    } finally {
      server.close();
      await connection.close();
    }
  },
);
