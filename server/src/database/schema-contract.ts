import { isDeepStrictEqual } from "node:util";
import type { Schema, SchemaType } from "mongoose";
import { expandFields, type CollectionName, type SchemaManifest } from "./schema-manifest.ts";

export const persistentSchemaOptions = Object.freeze({
  strict: "throw",
  autoCreate: false,
  autoIndex: false,
  bufferCommands: false,
  versionKey: false,
} as const);

const instanceToManifest = new Map([
  ["ObjectId", "Schema.Types.ObjectId"],
  ["String", "String"],
  ["Boolean", "Boolean"],
  ["Int32", "Schema.Types.Int32"],
  ["BigInt", "Schema.Types.BigInt"],
  ["Date", "Date"],
]);

function contractFields(schema: Schema) {
  const found = new Map<string, { kind: string; path: SchemaType }>();
  function walk(schema: Schema, prefix: string) {
    schema.eachPath((key, path) => {
      const name = prefix + key;
      const child = (path as SchemaType & { schema?: Schema }).schema;
      if (child) {
        if (child.options.strict !== "throw") throw new Error("Embedded schemas must be strict.");
        const items = path.instance === "Array";
        found.set(name, { kind: items ? "[Schema]" : "Schema", path });
        walk(child, name + (items ? "[]." : "."));
      } else {
        const element = path.getEmbeddedSchemaType();
        const kind =
          path.instance === "Array" && element
            ? `[${instanceToManifest.get(element.instance) ?? "unsupported"}]`
            : (instanceToManifest.get(path.instance) ?? "unsupported");
        found.set(name, { kind, path });
      }
    });
  }

  walk(schema, "");
  return found;
}

export function assertSchemaContract(
  manifest: SchemaManifest,
  name: CollectionName,
  schema: Schema,
): void {
  for (const [key, value] of Object.entries(persistentSchemaOptions)) {
    if (schema.get(key as keyof typeof persistentSchemaOptions) !== value) {
      throw new Error("Persistent schema options do not match the database contract.");
    }
  }

  const entry = manifest.collections[name];
  const expected = expandFields(entry.fields, manifest.embeddedShapes);
  const actual = contractFields(schema);

  if (actual.size !== Object.keys(expected).length) {
    throw new Error("Persistent fields do not match the database contract.");
  }
  for (const [key, field] of Object.entries(expected)) {
    const type = actual.get(key);
    if (!type || type.kind !== field.mongooseType) {
      throw new Error(
        `Persistent field type or path does not match the database contract (${key}).`,
      );
    }
    const required = type.path.options.required;
    // Mongoose supplies the top-level ObjectId before inserting a new document.
    if (
      key !== "_id" &&
      ((field.required === true && required !== true) ||
        (field.required !== true && required === true))
    ) {
      throw new Error(`Persistent field presence does not match the database contract (${key}).`);
    }
    if (key !== "_id" && Boolean(type.path.options.immutable) !== (field.immutable === true)) {
      throw new Error(
        `Persistent field immutability does not match the database contract (${key}).`,
      );
    }
    if (field.sensitive && type.path.options.select !== false) {
      throw new Error(`Sensitive fields must be excluded by default (${key}).`);
    }
    const enumValues = (type.path as SchemaType & { enumValues?: string[] }).enumValues ?? [];
    if (!isDeepStrictEqual([...enumValues].sort(), [...(field.enum ?? [])].sort())) {
      throw new Error(`Persistent field enum does not match the database contract (${key}).`);
    }
  }

  const indexes = schema.indexes();
  if (indexes.length !== entry.indexes.length) {
    throw new Error("Indexes do not match the database contract.");
  }
  for (const index of entry.indexes) {
    const actual = indexes.find(([, options]) => options.name === index.name);
    if (!actual)
      throw new Error("Index declared in the database contract is missing from the schema.");
    const [keys, options] = actual;
    if (
      !isDeepStrictEqual(Object.entries(keys), Object.entries(index.keys)) ||
      (options.unique ?? false) !== index.unique ||
      !isDeepStrictEqual(options.partialFilterExpression, index.partialFilterExpression) ||
      options.expireAfterSeconds !== index.expireAfterSeconds ||
      Object.keys(options).some(
        (key) => !["name", "unique", "partialFilterExpression", "expireAfterSeconds"].includes(key),
      )
    ) {
      throw new Error("Index options do not match the database contract.");
    }
  }
}
