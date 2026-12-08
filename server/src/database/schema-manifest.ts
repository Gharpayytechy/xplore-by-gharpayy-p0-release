import { readFileSync } from "node:fs";
import { z } from "zod";

const collectionNames = [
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
] as const;
export const collectionName = z.enum(collectionNames);
export type CollectionName = z.infer<typeof collectionName>;

const externalRoles = ["Customer", "Property Owner"] as const;
const companyRoles = ["Super Admin", "Operator", "Manager", "Reviewer"] as const;
const text = z.string().min(1);
const equality = z.union([z.string(), z.number(), z.boolean()]);
const field = z.strictObject({
  bsonType: z.enum(["objectId", "string", "bool", "int", "long", "date", "object", "array"]),
  mongooseType: z.enum([
    "Schema.Types.ObjectId",
    "String",
    "Boolean",
    "Schema.Types.Int32",
    "Schema.Types.BigInt",
    "Date",
    "Schema",
    "[String]",
    "[Schema.Types.ObjectId]",
    "[Schema]",
  ]),
  required: z.union([z.boolean(), z.literal("conditional")]),
  default: z.json(),
  validation: text,
  purpose: text,
  source: text,
  immutable: z.boolean().optional(),
  sensitive: z.boolean().optional(),
  enum: z.array(text).min(1).optional(),
  shape: text.optional(),
});
const fields = z.record(
  text.regex(/^[a-zA-Z_][a-zA-Z_0-9]*(?:\[\])?(?:\.[a-zA-Z_][a-zA-Z_0-9]*(?:\[\])?)*$/),
  field,
);
const index = z.strictObject({
  name: text,
  keys: z.record(text, z.union([z.literal(1), z.literal(-1)])),
  unique: z.boolean(),
  purpose: text,
  partialFilterExpression: z
    .record(
      text,
      z.union([
        equality,
        z.strictObject({ $exists: z.literal(true) }),
        z.strictObject({ $in: z.array(equality).min(1) }),
      ]),
    )
    .optional(),
  expireAfterSeconds: z.int().nonnegative().optional(),
});
const collection = z.strictObject({
  model: text.regex(/^[A-Z][A-Za-z0-9]*$/),
  status: z.enum(["proposed", "approved"]),
  purpose: text,
  lifecycle: text,
  pending: z.array(text),
  fields,
  relationships: z.array(
    z.strictObject({
      field: text,
      target: z.union([collectionName, z.literal("polymorphic")]),
      cardinality: text,
      required: z.enum(["required", "optional", "conditional"]),
      lifecycle: text,
    }),
  ),
  indexes: z.array(index),
});

const identityCollections = z.tuple([z.literal("users"), z.literal("sessions")]);
const manifestSchema = z.strictObject({
  manifestVersion: z.literal(1),
  baselineCommit: text.regex(/^[0-9a-f]{7,40}$/),
  database: z.literal("MongoDB Atlas"),
  status: z.enum(["architecture-baseline-only", "approved"]),
  provisioningAuthorized: z.boolean(),
  schemaStatus: z.enum(["proposed-pending-approval", "approved"]),
  sources: z.array(text).min(1),
  roles: z.tuple([
    z.literal(externalRoles[0]),
    z.literal(externalRoles[1]),
    z.literal(companyRoles[0]),
    z.literal(companyRoles[1]),
    z.literal(companyRoles[2]),
    z.literal(companyRoles[3]),
  ]),
  portals: z.strictObject({
    External: z.strictObject({
      roles: z.tuple([z.literal(externalRoles[0]), z.literal(externalRoles[1])]),
      ui: text,
      collections: identityCollections,
    }),
    Company: z.strictObject({
      roles: z.tuple([
        z.literal(companyRoles[0]),
        z.literal(companyRoles[1]),
        z.literal(companyRoles[2]),
        z.literal(companyRoles[3]),
      ]),
      ui: text,
      collections: identityCollections,
    }),
  }),
  superAdminManagedRoles: z.tuple([
    z.literal("Property Owner"),
    z.literal("Operator"),
    z.literal("Manager"),
    z.literal("Reviewer"),
  ]),
  superAdminAccountActions: z.tuple([
    z.literal("create"),
    z.literal("assignRole"),
    z.literal("issueTemporaryPassword"),
    z.literal("resetPassword"),
    z.literal("activate"),
    z.literal("deactivate"),
  ]),
  persistencePolicy: z.strictObject({
    strict: z.literal("throw"),
    autoCreate: z.literal(false),
    autoIndex: z.literal(false),
    versionKey: z.literal(false),
    embeddedId: z.literal(false),
    optionalDefaults: text,
  }),
  pendingDecisions: z.record(text, text),
  embeddedShapes: z.record(text, fields),
  collections: z.record(collectionName, collection),
});

export type SchemaManifest = z.infer<typeof manifestSchema>;
export type ManifestFields = z.infer<typeof fields>;

const bsonByMongooseType = {
  "Schema.Types.ObjectId": "objectId",
  String: "string",
  Boolean: "bool",
  "Schema.Types.Int32": "int",
  "Schema.Types.BigInt": "long",
  Date: "date",
  Schema: "object",
  "[String]": "array",
  "[Schema.Types.ObjectId]": "array",
  "[Schema]": "array",
} as const;

export function expandFields(
  fields: ManifestFields,
  shapes: SchemaManifest["embeddedShapes"],
): ManifestFields {
  const expanded: ManifestFields = Object.create(null) as ManifestFields;

  function add(entries: ManifestFields, prefix: string, ancestors: string[]) {
    for (const [name, value] of Object.entries(entries)) {
      const path = prefix + name;
      if (
        Object.hasOwn(expanded, path) ||
        bsonByMongooseType[value.mongooseType] !== value.bsonType ||
        (value.enum &&
          (value.bsonType !== "string" || new Set(value.enum).size !== value.enum.length))
      ) {
        throw new Error("Invalid field contract.");
      }
      expanded[path] = value;
      if (!value.shape) continue;
      const shape = Object.hasOwn(shapes, value.shape) ? shapes[value.shape] : undefined;
      if (
        !shape ||
        ancestors.includes(value.shape) ||
        !["Schema", "[Schema]"].includes(value.mongooseType)
      ) {
        throw new Error("Invalid embedded field contract.");
      }
      add(shape, path + (value.bsonType === "array" ? "[]." : "."), [...ancestors, value.shape]);
    }
  }

  add(fields, "", []);
  return expanded;
}

function validateConsistency(manifest: SchemaManifest) {
  const entries = Object.values(manifest.collections);
  const approved = entries.filter(({ status }) => status === "approved");
  if (
    new Set(entries.map(({ model }) => model)).size !== collectionNames.length ||
    manifest.portals.External.ui === manifest.portals.Company.ui ||
    manifest.collections.users.fields["role"]?.enum?.join() !== manifest.roles.join() ||
    (manifest.schemaStatus === "approved") !== approved.length > 0 ||
    (manifest.status === "approved") !== approved.length > 0 ||
    (manifest.provisioningAuthorized && approved.length === 0)
  ) {
    throw new Error("Inconsistent database baseline.");
  }

  for (const shape of Object.values(manifest.embeddedShapes))
    expandFields(shape, manifest.embeddedShapes);
  for (const entry of entries) {
    const fields = expandFields(entry.fields, manifest.embeddedShapes);
    if (
      fields["_id"]?.bsonType !== "objectId" ||
      (entry.status === "approved" && entry.pending.length > 0) ||
      entry.pending.some((decision) => !Object.hasOwn(manifest.pendingDecisions, decision))
    ) {
      throw new Error("Inconsistent collection contract.");
    }
    for (const relationship of entry.relationships) {
      if (fields[relationship.field]?.bsonType !== "objectId")
        throw new Error("Invalid relationship.");
    }
    const indexFields = new Map(
      Object.entries(fields).map(([key, value]) => [key.replaceAll("[]", ""), value]),
    );
    const names = new Set<string>();
    for (const index of entry.indexes) {
      const keys = Object.keys(index.keys);
      if (
        names.has(index.name) ||
        keys.length === 0 ||
        [...keys, ...Object.keys(index.partialFilterExpression ?? {})].some(
          (key) => !indexFields.has(key),
        ) ||
        (index.expireAfterSeconds !== undefined &&
          (keys.length !== 1 || indexFields.get(keys[0]!)?.bsonType !== "date"))
      ) {
        throw new Error("Invalid index contract.");
      }
      names.add(index.name);
    }
  }
}

function freeze(value: unknown): void {
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
}

export function loadSchemaManifest(
  source = new URL("../../../docs/database/schema-manifest.json", import.meta.url),
): SchemaManifest {
  try {
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(source, "utf8")));
    validateConsistency(manifest);
    freeze(manifest);
    return manifest;
  } catch {
    throw new Error("Database schema manifest is missing, invalid or inconsistent.");
  }
}
