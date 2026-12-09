/* eslint-disable @typescript-eslint/no-explicit-any */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { readConfig } from "../config/env.ts";
import { createDatabase } from "../database/connection.ts";
import { assertProvisioningAuthorized } from "../database/model-registry.ts";
import { loadSchemaManifest } from "../database/schema-manifest.ts";
import { authModels, collections } from "./models.ts";
import { authStorage, assertAuthStorage, isLocalAuthDatabase } from "./storage.ts";
import { email, hashPassword, password, superAdminDetails } from "./security.ts";
import { propertyStorage } from "../property/models.ts";
import { allModels, extraStorage, legacyExtraStorage } from "../database/all-models.ts";

const manifest = loadSchemaManifest();
const [action, accountEmail, displayName, mobile] = process.argv.slice(2);
const configuration = readConfig().database;

if (
  process.env["NODE_ENV"] === "production" ||
  !isLocalAuthDatabase(configuration) ||
  !configuration
) {
  throw new Error("Authentication administration requires the dedicated local Xplore replica set.");
}

const database = createDatabase(configuration);
let stage = "connection";
try {
  if (!(await database.connect())) throw new Error("Local database unavailable.");
  const connection = database.getConnection();
  if (!connection?.db) throw new Error("Local database unavailable.");
  const db = connection.db;
  stage = "provisioning";
  if (action === "provision") {
    const provisioned = [
      ...collections,
      ...propertyStorage(manifest).map((item) => item.name),
      ...extraStorage(manifest).map((item) => item.name),
    ];
    for (const name of provisioned) assertProvisioningAuthorized(manifest, name);
    const existing = await db.listCollections({}, { nameOnly: false }).toArray();
    if (existing.some(({ name }) => !provisioned.some((allowed) => allowed === name))) {
      throw new Error("Unexpected collections. Provisioning cancelled.");
    }
    allModels(connection, manifest);
    const schemas: any[] = [
      ...(authStorage(manifest) as any[]),
      ...propertyStorage(manifest),
      ...extraStorage(manifest),
    ];
    const legacySchemas = legacyExtraStorage(manifest);
    const isLegacyFlatValidator = (name: string, value: unknown) => {
      if (name === "properties" || name === "property_ownerships" || name === "units") return false;
      const schema = (value as any)?.$jsonSchema;
      if (!schema || schema.bsonType !== "object" || schema.additionalProperties !== false)
        return false;
      const allowed = new Set([
        "_id",
        ...Object.keys(
          manifest.collections[name as keyof typeof manifest.collections]?.fields ?? {},
        ),
      ]);
      return Object.entries(schema.properties ?? {}).every(
        ([key, leaf]: any) => allowed.has(key) && !leaf.properties && !leaf.items,
      );
    };
    for (const schema of schemas as any[]) {
      stage = `validator ${schema.name}`;
      const { name, validator, indexes } = schema;
      const existingCollection = existing.find((item) => item.name === name);
      if (
        existingCollection &&
        !isDeepStrictEqual(existingCollection.options?.["validator"], validator)
      ) {
        const isPhase5Placeholder =
          name === "properties" || name === "property_ownerships" || name === "units";
        const currentValidator = existingCollection.options?.["validator"];
        const legacyPhase5Validator =
          (name === "properties" || name === "property_ownerships" || name === "units") &&
          currentValidator?.$jsonSchema?.additionalProperties === false &&
          currentValidator.$jsonSchema.properties?._id === undefined;
        const legacyExtraValidator =
          name !== "properties" &&
          name !== "property_ownerships" &&
          name !== "units" &&
          (isDeepStrictEqual(
            currentValidator,
            legacySchemas.find((item) => item.name === name)?.validator,
          ) ||
            isLegacyFlatValidator(name, currentValidator));
        if (
          !legacyPhase5Validator &&
          !legacyExtraValidator &&
          (!isPhase5Placeholder ||
            !isDeepStrictEqual(currentValidator, {
              $jsonSchema: { bsonType: "object", additionalProperties: false },
            }))
        ) {
          throw new Error("Existing collection validator differs; request a reviewed migration.");
        }
        await db.command({
          collMod: name,
          validator,
          validationLevel: "strict",
          validationAction: "error",
        });
      }
      if (existingCollection) {
        for (const current of await db.collection(name).indexes()) {
          if (current.name === "_id_") continue;
          const expected = indexes.find((index: any) => index.name === current.name);
          if (
            !expected ||
            !isDeepStrictEqual(Object.entries(expected.keys), Object.entries(current.key)) ||
            Boolean(current.unique) !== expected.unique ||
            current.expireAfterSeconds !== expected.expireAfterSeconds ||
            !isDeepStrictEqual(current.partialFilterExpression, expected.partialFilterExpression)
          ) {
            throw new Error("Existing index differs; request a reviewed migration.");
          }
        }
      }
    }
    for (const schema of schemas as any[]) {
      stage = `index ${schema.name}`;
      const { name, validator, indexes } = schema;
      if (!existing.some((item) => item.name === name)) {
        await db.createCollection(name, {
          validator,
          validationLevel: "strict",
          validationAction: "error",
        });
      }
      await db.collection(name).createIndexes(
        (indexes as any[]).map(
          ({ keys, name, unique, partialFilterExpression, expireAfterSeconds }: any) => ({
            key: keys,
            name,
            unique,
            ...(partialFilterExpression && { partialFilterExpression }),
            ...(expireAfterSeconds !== undefined && { expireAfterSeconds }),
          }),
        ),
      );
    }
    console.info("Provisioned all 17 authorized application collections.");
  } else if (action === "bootstrap" || action === "recover") {
    // Check the namespaces first so a credential write cannot implicitly create a collection.
    stage = "storage verification";
    await assertAuthStorage(db, manifest);
    stage = "credential validation";
    const models = authModels(connection, manifest);
    const supplied = password.safeParse(readFileSync(0, "utf8").replace(/\r?\n$/, ""));
    if (!supplied.success)
      throw new Error("Provide a password of at least 12 characters via stdin.");
    const passwordHash = await hashPassword(supplied.data);
    const payload =
      action === "bootstrap"
        ? z.strictObject(superAdminDetails).safeParse({
            email: accountEmail,
            displayName,
            ...(mobile !== undefined && { mobile }),
          })
        : email.safeParse(accountEmail);
    if (!payload.success) throw new Error("Invalid account details.");
    stage = "account transaction";
    await connection.transaction(async (session) => {
      let target;
      if (action === "bootstrap") {
        if (await models.users.exists({ role: "Super Admin" }).session(session)) {
          throw new Error("The initial Super Admin already exists.");
        }
        stage = "user creation";
        const [created] = await models.users.create(
          [
            {
              ...(payload.data as { email: string; displayName: string; mobile?: string }),
              passwordHash,
              emailVerified: false,
              role: "Super Admin",
              status: "Active",
              credentialState: "Permanent",
              passwordChangedAt: new Date(),
            },
          ],
          { session },
        );
        target = created!._id;
      } else {
        const existing = await models.users.findOneAndUpdate(
          { role: "Super Admin", email: payload.data },
          {
            $set: {
              passwordHash,
              status: "Active",
              credentialState: "Permanent",
              passwordChangedAt: new Date(),
            },
            $unset: { temporaryPasswordExpiresAt: "" },
            $inc: { revision: 1 },
          },
          { session },
        );
        if (!existing) throw new Error("Super Admin recovery failed.");
        target = existing._id;
        await models.sessions.updateMany(
          { userId: target, revokedAt: { $exists: false } },
          { $set: { revokedAt: new Date() }, $inc: { revision: 1 } },
          { session },
        );
      }
      stage = "audit creation";
      await models.audit_events.create(
        [
          {
            requestId: randomUUID(),
            action: `super_admin.${action}`,
            entityType: "users",
            entityId: target,
            outcome: "Succeeded",
          },
        ],
        { session },
      );
    });
    console.info(
      action === "bootstrap" ? "Initial Super Admin created." : "Super Admin recovered.",
    );
  } else {
    throw new Error("Unknown local authentication operation.");
  }
} catch (error) {
  const code =
    error && typeof error === "object" && "code" in error && Number.isInteger(error.code)
      ? error.code
      : undefined;
  console.error(
    `Local authentication operation failed during ${stage}${code === undefined ? "" : ` (code ${code})`}. Check input, provisioning state and local database availability.`,
  );
  process.exitCode = 1;
} finally {
  await database.close().catch(() => {
    process.exitCode = 1;
  });
}
