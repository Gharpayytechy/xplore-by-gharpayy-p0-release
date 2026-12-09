import { isDeepStrictEqual } from "node:util";
import type { Connection } from "mongoose";
import type { DatabaseConfig } from "../database/connection.ts";
import type { SchemaManifest } from "../database/schema-manifest.ts";
import { collections, superAdminRole } from "./models.ts";

export function isLocalAuthDatabase(config: DatabaseConfig | undefined): config is DatabaseConfig {
  return (
    config?.uri === "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev" &&
    /^xplore_(dev|auth_test_[a-z0-9]+)$/.test(config.name)
  );
}

export function authStorage(manifest: SchemaManifest) {
  return collections.map((name) => {
    const contract = manifest.collections[name];
    type Shape = {
      bsonType: string;
      properties?: Record<string, Shape>;
      required?: string[];
      additionalProperties?: boolean;
      enum?: string[];
      pattern?: string;
      items?: Shape;
      anyOf?: Array<Partial<Shape>>;
    };
    const root: Shape = {
      bsonType: "object",
      additionalProperties: false,
      properties: {},
      required: [],
    };
    for (const [path, field] of Object.entries(contract.fields)) {
      const [first, nested] = path.split(".");
      if (!first) throw new Error("Invalid persistent field");
      let parent = root;
      if (nested) {
        root.properties![first] ??= {
          bsonType: "object",
          additionalProperties: false,
          properties: {},
          required: [],
        };
        parent = root.properties![first];
      }
      const key = nested ?? first;
      parent.properties![key] = {
        bsonType: field.bsonType,
        ...(field.enum && { enum: field.enum }),
        ...(field.mongooseType === "[String]" && { items: { bsonType: "string" } }),
        ...(path === "mobile" && { pattern: "^\\+[1-9][0-9]{7,14}$" }),
        ...(path === "tokenDigest" && { pattern: "^[a-f0-9]{64}$" }),
        ...(path === "passwordHash" && { pattern: "^\\$argon2id\\$" }),
      };
      if (field.required === true) parent.required!.push(key);
    }
    for (const field of Object.values(root.properties!))
      if (field.required?.length === 0) delete field.required;
    // Mobile is conditional: optional for the single Super Admin, required for every other role.
    if (name === "users")
      root.anyOf = [
        { properties: { role: { bsonType: "string", enum: [superAdminRole] } } },
        { required: ["mobile"] },
      ];
    return { name, validator: { $jsonSchema: root }, indexes: contract.indexes };
  });
}

export async function assertAuthStorage(
  db: NonNullable<Connection["db"]>,
  manifest: SchemaManifest,
) {
  for (const { name, validator, indexes } of authStorage(manifest)) {
    const record = await db.listCollections({ name }, { nameOnly: false }).next();
    if (
      !record ||
      !isDeepStrictEqual(record.options?.["validator"], validator) ||
      record.options?.["validationAction"] !== "error" ||
      record.options?.["validationLevel"] !== "strict"
    ) {
      throw new Error("Run approved local authentication provisioning before enabling auth.");
    }
    const actual = await db.collection(name).indexes();
    if (
      actual.length !== indexes.length + 1 ||
      indexes.some((value) => {
        const index = actual.find((item) => item.name === value.name);
        return (
          !index ||
          !isDeepStrictEqual(Object.entries(index.key), Object.entries(value.keys)) ||
          Boolean(index.unique) !== value.unique ||
          index.expireAfterSeconds !== value.expireAfterSeconds ||
          !isDeepStrictEqual(index.partialFilterExpression, value.partialFilterExpression)
        );
      })
    )
      throw new Error("Local authentication indexes do not match the manifest.");
  }
}
