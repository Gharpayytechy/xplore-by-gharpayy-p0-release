import { writeFile } from "node:fs/promises";
import { readConfig } from "../config/env.ts";
import { createDatabase } from "./connection.ts";
import { loadSchemaManifest } from "./schema-manifest.ts";
import { authStorage } from "../auth/storage.ts";
import { propertyStorage } from "../property/models.ts";
import { extraStorage } from "./all-models.ts";

const targets = [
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
] as const;
const manifest = loadSchemaManifest();
const database = createDatabase(readConfig().database);
if (!(await database.connect())) throw new Error("Local database unavailable.");
try {
  const db = database.getConnection()?.db;
  if (!db) throw new Error("Local database unavailable.");
  const expected = [
    ...authStorage(manifest),
    ...propertyStorage(manifest),
    ...extraStorage(manifest),
  ];
  const rollback: Record<string, unknown> = {};
  for (const name of targets) {
    const current = await db.listCollections({ name }, { nameOnly: false }).next();
    if (!current) throw new Error(`Missing collection ${name}.`);
    const contract = expected.find((item) => item.name === name);
    if (!contract) throw new Error(`Missing manifest contract ${name}.`);
    const total = await db.collection(name).countDocuments();
    const valid = await db
      .collection(name)
      .countDocuments({ $jsonSchema: contract.validator.$jsonSchema });
    if (total !== valid)
      throw new Error(
        `${name} contains ${total - valid} documents outside the approved validator.`,
      );
    rollback[name] = current.options?.validator ?? null;
  }
  const rollbackPath = `/tmp/xplore-dev-validator-rollback-${Date.now()}.json`;
  await writeFile(rollbackPath, JSON.stringify(rollback, null, 2), { mode: 0o600 });
  for (const name of targets) {
    const contract = expected.find((item) => item.name === name)!;
    await db.command({
      collMod: name,
      validator: contract.validator,
      validationLevel: "strict",
      validationAction: "error",
    });
  }
  console.info(JSON.stringify({ migrated: targets, rollbackPath }));
} finally {
  await database.close();
}
