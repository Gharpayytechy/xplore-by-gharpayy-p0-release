import { Schema, type Connection } from "mongoose";
import { createModelRegistry } from "./model-registry.ts";
import { expandFields, type SchemaManifest } from "./schema-manifest.ts";
import { authModels } from "../auth/models.ts";
import { propertyModels } from "../property/models.ts";
import { persistentSchemaOptions } from "./schema-contract.ts";
/* eslint-disable @typescript-eslint/no-explicit-any */

const extraCollections = [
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
] as const;
export type AllModels = ReturnType<typeof authModels> &
  ReturnType<typeof propertyModels> &
  Record<string, any>;
const modelCache = new WeakMap<Connection, AllModels>();
const descriptiveDefaults = new Set(["allocated in transaction", "approved zone list"]);
const types = {
  "Schema.Types.ObjectId": Schema.Types.ObjectId,
  String,
  Boolean,
  "Schema.Types.Int32": Schema.Types.Int32,
  "Schema.Types.BigInt": Schema.Types.BigInt,
  Date,
  "[String]": [String],
} as const;

function buildSchema(manifest: SchemaManifest, name: (typeof extraCollections)[number]) {
  const contract = manifest.collections[name];
  const schema = new Schema({}, persistentSchemaOptions);
  const arrays = new Map<string, Record<string, unknown>>();
  const embedded = (shape: string) => {
    const child = new Schema({}, { _id: false, strict: "throw" });
    const fields = manifest.embeddedShapes[shape];
    if (!fields) throw new Error(`Unknown embedded shape ${shape}`);
    const childArrays = new Map<string, Record<string, unknown>>();
    for (const [key, field] of Object.entries(fields)) {
      if (field.mongooseType === "[Schema]") {
        childArrays.set(key, {});
        continue;
      }
      const arrayMatch = key.match(/^([^.[\]]+)\[\]\.(.+)$/);
      if (arrayMatch) {
        const values = childArrays.get(arrayMatch[1]!) ?? {};
        values[arrayMatch[2]!] = {
          type: types[field.mongooseType as keyof typeof types],
          required: field.required === true,
          ...(field.enum && { enum: field.enum }),
        };
        childArrays.set(arrayMatch[1]!, values);
        continue;
      }
      const type = types[field.mongooseType as keyof typeof types];
      if (!type) throw new Error(`Unsupported embedded manifest type ${field.mongooseType}`);
      child.path(key, {
        type,
        required: field.required === true,
        ...(field.enum && { enum: field.enum }),
        ...(field.sensitive && { select: false }),
      });
    }
    for (const [key, values] of childArrays)
      child.path(key, {
        type: [new Schema(values, { _id: false, strict: "throw" })],
        required: fields[key]?.required === true,
      });
    return child;
  };
  for (const [path, field] of Object.entries(contract.fields)) {
    if (path === "_id") continue;
    if (field.mongooseType === "[Schema]") {
      arrays.set(path, {});
      continue;
    }
    const arrayMatch = path.match(/^([^.[\]]+)\[\]\.(.+)$/);
    if (arrayMatch) {
      const [, arrayName, child] = arrayMatch;
      const fields = arrays.get(arrayName!) ?? {};
      fields[child!] = {
        type: types[field.mongooseType as keyof typeof types],
        required: field.required === true,
        ...(field.enum && { enum: field.enum }),
        ...(field.immutable && { immutable: true }),
      };
      arrays.set(arrayName!, fields);
      continue;
    }
    const type =
      field.mongooseType === "Schema"
        ? embedded(field.shape ?? "")
        : types[field.mongooseType as keyof typeof types];
    if (!type) throw new Error(`Unsupported manifest type ${field.mongooseType}`);
    schema.path(path, {
      type,
      required: field.required === true,
      ...(field.enum && { enum: field.enum }),
      ...(field.immutable && { immutable: true }),
      ...(field.sensitive && { select: false }),
      // Manifest defaults are partly descriptive ("server clock", "allocated in transaction");
      // only literal values become Mongoose defaults, matching the auth model mapping.
      ...(field.default === "server clock"
        ? { default: Date.now }
        : field.default !== null &&
          typeof field.default !== "object" &&
          !descriptiveDefaults.has(String(field.default)) && { default: field.default }),
    });
  }
  for (const [arrayName, fields] of arrays)
    schema.path(arrayName, {
      type: [new Schema(fields, { _id: false, strict: "throw" })],
      required: contract.fields[arrayName]?.required === true,
    });
  for (const index of contract.indexes)
    schema.index(index.keys, {
      name: index.name,
      unique: index.unique,
      ...(index.partialFilterExpression && {
        partialFilterExpression: index.partialFilterExpression,
      }),
      ...(index.expireAfterSeconds !== undefined && {
        expireAfterSeconds: index.expireAfterSeconds,
      }),
    });
  return schema;
}

export function allModels(connection: Connection, manifest: SchemaManifest): AllModels {
  const cached = modelCache.get(connection);
  if (cached) return cached;
  const registry = createModelRegistry(connection, manifest);
  const base = { ...authModels(connection, manifest), ...propertyModels(connection, manifest) };
  const extra = Object.fromEntries(
    extraCollections.map((name) => [name, registry.register(name, buildSchema(manifest, name))]),
  );
  const models = { ...base, ...extra } as AllModels;
  modelCache.set(connection, models);
  return models;
}

export function extraStorage(manifest: SchemaManifest) {
  function validator(name: (typeof extraCollections)[number]) {
    const expanded = expandFields(manifest.collections[name].fields, manifest.embeddedShapes);
    type Node = {
      properties?: Record<string, Node>;
      items?: Node;
      bsonType?: string;
      enum?: string[];
      required?: string[];
      additionalProperties?: boolean;
    };
    const root: Node = {
      bsonType: "object",
      additionalProperties: false,
      properties: {},
      required: [],
    };
    for (const [path, field] of Object.entries(expanded)) {
      if (path === "_id") continue;
      const segments = path.split(".");
      let node = root;
      for (const [index, segment] of segments.entries()) {
        const array = segment.endsWith("[]");
        const key = array ? segment.slice(0, -2) : segment;
        node.properties ??= {};
        if (array) {
          const existing = node.properties[key] ?? {};
          existing.bsonType = "array";
          existing.items ??= {
            bsonType: "object",
            additionalProperties: false,
            properties: {},
            required: [],
          };
          node.properties[key] = existing;
          node = node.properties[key]!.items!;
        } else {
          node.properties[key] ??= {};
          if (index < segments.length - 1) {
            node.properties[key]!.additionalProperties = false;
            node.properties[key]!.properties ??= {};
          }
          node = node.properties[key]!;
        }
      }
      node.bsonType = field.bsonType;
      if (field.enum) node.enum = field.enum;
      const parentPath = segments.slice(0, -1);
      const leaf = segments.at(-1)!.replace(/\[\]$/, "");
      let parent = root;
      for (const segment of parentPath) {
        const array = segment.endsWith("[]");
        const key = array ? segment.slice(0, -2) : segment;
        parent = array ? parent.properties![key]!.items! : parent.properties![key]!;
      }
      if (field.required === true) (parent.required ??= []).push(leaf);
    }
    root.properties!._id = { bsonType: "objectId" };
    root.required!.unshift("_id");
    return { $jsonSchema: root };
  }
  return extraCollections.map((name) => {
    return {
      name,
      validator: validator(name),
      indexes: manifest.collections[name].indexes,
    };
  });
}

/** The pre-recursive validator shape is retained only for exact, reviewed upgrades. */
export function legacyExtraStorage(manifest: SchemaManifest) {
  return extraCollections.map((name) => {
    const contract = manifest.collections[name];
    const properties: Record<string, unknown> = {};
    const required = ["_id"];
    for (const [path, field] of Object.entries(contract.fields)) {
      if (path === "_id" || path.includes(".") || path.includes("[]")) continue;
      properties[path] = {
        properties: {},
        bsonType: field.bsonType,
        ...(field.enum ? { enum: field.enum } : {}),
      };
      if (field.required === true) required.push(path);
    }
    properties._id = { bsonType: "objectId" };
    return {
      name,
      validator: {
        $jsonSchema: {
          bsonType: "object",
          additionalProperties: false,
          properties,
          required,
        },
      },
      indexes: contract.indexes,
    };
  });
}
