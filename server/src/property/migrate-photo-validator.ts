import { isDeepStrictEqual } from "node:util";
import { writeFile } from "node:fs/promises";
import mongoose from "mongoose";
import { loadSchemaManifest } from "../database/schema-manifest.ts";
import { propertyStorage } from "./models.ts";

const connection = await mongoose
  .createConnection("mongodb://127.0.0.1:27018/?replicaSet=xplore-dev", {
    dbName: "xplore_dev",
    autoCreate: false,
    autoIndex: false,
    serverSelectionTimeoutMS: 3000,
  })
  .asPromise();
try {
  const db = connection.db!;
  const name = "properties";
  const expected = propertyStorage(loadSchemaManifest()).find((entry) => entry.name === name)!;
  const before = await db.listCollections({ name }, { nameOnly: false }).next();
  if (!before?.options?.validator)
    throw new Error("The existing properties validator is required.");
  if (isDeepStrictEqual(before.options.validator, expected.validator)) {
    console.info("The approved photo validator is already installed.");
  } else {
    const properties = db.collection(name);
    const count = await properties.countDocuments();
    if (count !== (await properties.countDocuments(expected.validator))) {
      throw new Error("Existing property records do not fit the approved photo validator.");
    }
    const backupPath = `/tmp/xplore-dev-properties-validator-${Date.now()}.json`;
    await writeFile(backupPath, JSON.stringify(before.options, null, 2), {
      mode: 0o600,
      flag: "wx",
    });
    await db.command({
      collMod: name,
      validator: expected.validator,
      validationLevel: "strict",
      validationAction: "error",
    });
    const after = await db.listCollections({ name }, { nameOnly: false }).next();
    if (!isDeepStrictEqual(after?.options?.validator, expected.validator)) {
      throw new Error(`Validator verification failed. Backup at ${backupPath}`);
    }
    console.info(JSON.stringify({ validatedProperties: count, backupPath }));
  }
} finally {
  await connection.close();
}
