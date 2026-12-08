import type { Connection, Schema } from "mongoose";
import { assertSchemaContract } from "./schema-contract.ts";
import { collectionName, type SchemaManifest } from "./schema-manifest.ts";

function approvedCollection(manifest: SchemaManifest, name: string) {
  const parsed = collectionName.safeParse(name);
  if (!parsed.success) throw new Error("Collection is outside the database allowlist.");

  if (
    manifest.schemaStatus !== "approved" ||
    manifest.collections[parsed.data].status !== "approved"
  ) {
    throw new Error("Collection schema is pending approval.");
  }
  return parsed.data;
}

export function assertProvisioningAuthorized(manifest: SchemaManifest, name: string): void {
  if (!manifest.provisioningAuthorized || manifest.status !== "approved") {
    throw new Error("Database provisioning is not authorized.");
  }
  approvedCollection(manifest, name);
}

export function createModelRegistry(connection: Connection, manifest: SchemaManifest) {
  return {
    register(name: string, schema: Schema) {
      const authorizedName = approvedCollection(manifest, name);
      const { model } = manifest.collections[authorizedName];
      if (schema.options.collection && schema.options.collection !== authorizedName) {
        throw new Error("Persistent schema collection does not match the database contract.");
      }
      if (
        Object.hasOwn(connection.models, model) ||
        Object.values(connection.models).some((model) => model.collection.name === authorizedName)
      ) {
        throw new Error("A canonical model is already registered for this collection.");
      }

      assertSchemaContract(manifest, authorizedName, schema);
      return connection.model(model, schema, authorizedName);
    },
  };
}
