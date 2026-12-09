import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mongoose from "mongoose";
import { readConfig } from "../dist/config/env.js";
import { createDatabase } from "../dist/database/connection.js";
import {
  assertProvisioningAuthorized,
  createModelRegistry,
} from "../dist/database/model-registry.js";
import { persistentSchemaOptions } from "../dist/database/schema-contract.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";

const manifest = loadSchemaManifest();
const config = { uri: "mongodb://example.test:27017", name: "xplore_test" };

function fixture(content, run) {
  const folder = mkdtempSync(join(tmpdir(), "xplore-manifest-"));
  const path = join(folder, "schema-manifest.json");
  try {
    if (content !== undefined) writeFileSync(path, content);
    return run(path);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test("MongoDB configuration allows absence and validates paired settings without revealing credentials", () => {
  const MONGODB_URI = "mongodb+srv://example:synthetic-secret@cluster.example.test/";
  assert.equal(readConfig({}).database, undefined);
  assert.deepEqual(readConfig({ MONGODB_URI, MONGODB_DB_NAME: "xplore_dev" }).database, {
    uri: MONGODB_URI,
    name: "xplore_dev",
  });
  for (const [env, message] of [
    [{ MONGODB_URI }, "(MONGODB_DB_NAME)"],
    [{ MONGODB_DB_NAME: "xplore_dev" }, "(MONGODB_URI)"],
    [{ MONGODB_URI, MONGODB_DB_NAME: "invalid/name" }, "(MONGODB_DB_NAME)"],
    [{ MONGODB_URI: "https://synthetic-secret", MONGODB_DB_NAME: "xplore_dev" }, "(MONGODB_URI)"],
  ]) {
    assert.throws(
      () => readConfig(env),
      (error) => error.message === `Invalid environment configuration ${message}`,
    );
  }
});

test("the deployed manifest resolves to the canonical 17-collection baseline", () => {
  assert.deepEqual(Object.keys(manifest.collections), [
    "users",
    "sessions",
    "properties",
    "property_ownerships",
    "units",
    "availability",
    "enquiries",
    "rate_rules",
    "quotes",
    "bookings",
    "invoices",
    "payments",
    "tasks",
    "cohorts",
    "counters",
    "settings",
    "audit_events",
  ]);
  assert.equal(manifest.provisioningAuthorized, true);
  assert.deepEqual(
    Object.entries(manifest.collections)
      .filter(([, value]) => value.status === "approved")
      .map(([name]) => name),
    [
      "users",
      "sessions",
      "properties",
      "property_ownerships",
      "units",
      "availability",
      "enquiries",
      "rate_rules",
      "quotes",
      "bookings",
      "invoices",
      "payments",
      "tasks",
      "cohorts",
      "counters",
      "settings",
      "audit_events",
    ],
  );
  assert.ok(Object.isFrozen(manifest.collections.users.fields));
});

test("missing, malformed and inconsistent manifests fail closed", () => {
  const invalid = /Database schema manifest is missing, invalid or inconsistent/;
  for (const content of [undefined, "{", "{}"]) {
    fixture(content, (path) => assert.throws(() => loadSchemaManifest(path), invalid));
  }
  const malformed = [
    (m) => {
      delete m.collections.users;
    },
    (m) => {
      m.collections.sessions.model = m.collections.users.model;
    },
    (m) => {
      m.collections.customers = m.collections.users;
    },
    (m) => {
      m.collections.sessions.relationships[0].field = "missing";
    },
    (m) => {
      m.collections.users.indexes[0].keys.unknown = 1;
    },
    (m) => {
      m.collections.users.fields.email.bsonType = "int";
    },
    (m) => {
      m.collections.users.fields.role.enum.push("Unapproved role");
    },
    (m) => {
      m.persistencePolicy.autoCreate = true;
    },
    (m) => {
      m.schemaStatus = "proposed-pending-approval";
    },
  ];
  for (const change of malformed) {
    const candidate = structuredClone(manifest);
    change(candidate);
    fixture(JSON.stringify(candidate), (path) =>
      assert.throws(() => loadSchemaManifest(path), invalid),
    );
  }
});

test("actual manifest restricts provisioning to approved authentication collections", async () => {
  const connection = mongoose.createConnection();
  try {
    const registry = createModelRegistry(connection, manifest);
    const schema = new mongoose.Schema({}, persistentSchemaOptions);
    assert.throws(() => registry.register("unexpected", schema), /outside the database allowlist/);
    for (const name of ["settings", "properties", "property_ownerships", "units"]) {
      if (["properties", "property_ownerships", "units"].includes(name)) continue;
      assert.throws(() => registry.register(name, schema), /Persistent fields/);
      assert.doesNotThrow(() => assertProvisioningAuthorized(manifest, name));
    }
    assert.deepEqual(connection.modelNames(), []);
  } finally {
    await connection.destroy();
  }
});

test("isolated approved fixture checks schema drift, duplicate models and disabled automatic DDL", async () => {
  const candidate = structuredClone(manifest);
  candidate.status = "approved";
  candidate.schemaStatus = "approved";
  candidate.provisioningAuthorized = false;
  const model = candidate.collections.settings;
  model.status = "approved";
  model.pending = [];
  model.fields = { _id: model.fields._id, key: model.fields.key };
  const approved = fixture(JSON.stringify(candidate), (path) => loadSchemaManifest(path));
  const connection = mongoose.createConnection();
  try {
    const registry = createModelRegistry(connection, approved);
    const schema = new mongoose.Schema(
      { key: { type: String, required: true, immutable: true, default: "operations" } },
      persistentSchemaOptions,
    );
    schema.index({ key: 1 }, { name: "key_unique", unique: true });
    const wrong = schema.clone();
    wrong.add({ unapproved: String });
    assert.throws(() => registry.register("settings", wrong), /Persistent fields do not match/);

    const unsafe = schema.clone();
    unsafe.set("autoIndex", true);
    assert.throws(() => registry.register("settings", unsafe), /schema options do not match/);
    const wrongIndex = schema.clone();
    wrongIndex.removeIndex("key_unique");
    wrongIndex.index({ key: -1 }, { name: "key_unique", unique: true });
    assert.throws(() => registry.register("settings", wrongIndex), /Index options do not match/);

    const registered = registry.register("settings", schema);
    assert.equal(registered.collection.name, "settings");
    assert.equal(registered.schema.options.autoCreate, false);
    assert.equal(registered.schema.options.autoIndex, false);
    assert.equal(registered.schema.options.strict, "throw");
    assert.throws(() => new registered({ unauthorized: true }), /not in schema/);
    assert.throws(
      () => createModelRegistry(connection, approved).register("settings", schema),
      /already registered/,
    );
    assert.throws(() => assertProvisioningAuthorized(approved, "settings"), /not authorized/);
  } finally {
    await connection.destroy();
  }
});

class FakeConnection extends EventEmitter {
  readyState = 0;
  opens = 0;
  destroys = 0;
  pings = 0;
  failConnection = false;
  failPing = false;

  db = {
    command: async (command) => {
      assert.deepEqual(command, { ping: 1 });
      this.pings++;
      if (this.failPing) throw new Error("synthetic-secret");
    },
  };

  async openUri(uri, options) {
    this.opens++;
    assert.equal(uri, config.uri);
    assert.equal(options.dbName, config.name);
    assert.equal(options.autoCreate, false);
    assert.equal(options.autoIndex, false);
    assert.equal(options.bufferCommands, false);
    this.readyState = 2;
    await Promise.resolve();
    if (this.failConnection) {
      this.emit("error", new Error("synthetic-secret"));
      throw new Error("synthetic-secret");
    }
    this.readyState = 1;
  }

  async destroy() {
    this.destroys++;
    this.readyState = 0;
  }
}

test("database lifecycle shares one connection and one concurrent readiness probe", async () => {
  const connection = new FakeConnection();
  let created = 0;
  const db = createDatabase(config, () => {
    created++;
    return connection;
  });
  assert.equal(await db.isReady(), false);
  const connecting = db.connect();
  assert.equal(db.connect(), connecting);
  assert.equal(await connecting, true);
  assert.equal(await db.connect(), true);
  assert.equal(created, 1);
  assert.equal(connection.opens, 1);

  const probe = db.isReady();
  assert.equal(db.isReady(), probe);
  assert.equal(await probe, true);
  assert.equal(connection.pings, 1);
  connection.failPing = true;
  assert.equal(await db.isReady(), false);
  connection.failPing = false;
  assert.equal(await db.isReady(), true);
  connection.readyState = 0;
  assert.equal(await db.isReady(), false);
  assert.equal(await db.connect(), false);
  assert.equal(created, 1);

  const closing = db.close();
  assert.equal(closing, db.close());
  await closing;
  assert.equal(connection.destroys, 1);
  assert.equal(await db.connect(), false);
});

test("unconfigured and failed connections are unavailable, with redacted failure logs", async () => {
  const unconfigured = createDatabase(undefined, () => assert.fail("unexpected connection"));
  assert.equal(await unconfigured.connect(), false);
  assert.equal(await unconfigured.isReady(), false);
  await unconfigured.close();

  const failed = new FakeConnection();
  failed.failConnection = true;
  const live = new FakeConnection();
  const logs = [];
  const candidates = [failed, live];
  const db = createDatabase(
    config,
    () => candidates.shift(),
    (message) => logs.push(message),
  );
  assert.equal(await db.connect(), false);
  assert.equal(failed.destroys, 1);
  assert.equal(await db.isReady(), false);
  assert.match(logs.join("\n"), /MongoDB connection unavailable/);
  assert.doesNotMatch(logs.join("\n"), /synthetic-secret|example.test/);
  assert.equal(await db.connect(), true);
  assert.equal(await db.isReady(), true);
  await db.close();
  assert.equal(live.destroys, 1);
});

test("shutdown waits for an in-progress open and destroys the connection once", async () => {
  const connection = new FakeConnection();
  const db = createDatabase(config, () => connection);
  const opening = db.connect();
  const closing = db.close();
  assert.equal(await opening, false);
  await closing;
  assert.equal(connection.destroys, 1);
  assert.equal(await db.isReady(), false);
});
