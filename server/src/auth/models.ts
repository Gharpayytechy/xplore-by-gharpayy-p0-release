import { Schema, type Connection, type Types } from "mongoose";
import { createModelRegistry } from "../database/model-registry.ts";
import { persistentSchemaOptions } from "../database/schema-contract.ts";
import type { SchemaManifest } from "../database/schema-manifest.ts";

export const collections = ["users", "sessions", "audit_events"] as const;
export const superAdminRole = "Super Admin" satisfies SchemaManifest["roles"][number];
export type Role = SchemaManifest["roles"][number];
export type Portal = keyof SchemaManifest["portals"];
export type Purpose = "Full" | "PasswordChange";

export interface User {
  _id: Types.ObjectId;
  email: string;
  displayName: string;
  /** Absent only for the Super Admin; required for every other role. */
  mobile?: string;
  emailVerified: boolean;
  role: Role;
  status: "Pending" | "Active" | "Inactive";
  passwordHash?: string;
  credentialState: "Unset" | "Temporary" | "ChangePending" | "Permanent";
  temporaryPasswordExpiresAt?: Date;
  revision: number;
}

export interface Session {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  portal: Portal;
  purpose: Purpose;
  tokenDigest: string;
}

const types = {
  ObjectId: Schema.Types.ObjectId,
  String,
  Boolean,
  Int32: Schema.Types.Int32,
  Date,
};
const authTypes = {
  "Schema.Types.ObjectId": types.ObjectId,
  String: types.String,
  Boolean: types.Boolean,
  "Schema.Types.Int32": types.Int32,
  Date: types.Date,
  "[String]": [String],
  "[Schema]": Schema.Types.Mixed,
};

export function authModels(connection: Connection, manifest: SchemaManifest) {
  const registry = createModelRegistry(connection, manifest);
  return Object.fromEntries(
    collections.map((name) => {
      const contract = manifest.collections[name];
      const schema = new Schema(
        {},
        {
          ...persistentSchemaOptions,
          strictQuery: "throw",
          timestamps: name === "audit_events" ? { createdAt: true, updatedAt: false } : true,
        },
      );
      for (const [path, field] of Object.entries(contract.fields)) {
        if (path === "_id") continue;
        const kind = authTypes[field.mongooseType as keyof typeof authTypes];
        if (!kind) throw new Error("Unsupported authentication field type.");
        schema.path(path, {
          type: kind,
          required:
            name === "users" && path === "mobile"
              ? function (this: { role?: string }) {
                  return this.role !== superAdminRole;
                }
              : field.required === true,
          ...(field.immutable && { immutable: true }),
          ...(field.sensitive && { select: false }),
          ...(field.enum && { enum: field.enum }),
          ...(field.default === "server clock"
            ? { default: Date.now }
            : typeof field.default === "boolean" ||
                typeof field.default === "number" ||
                ["Active", "Pending", "Unset"].includes(String(field.default))
              ? { default: field.default }
              : Array.isArray(kind)
                ? { default: undefined }
                : {}),
        });
      }
      for (const {
        keys,
        name,
        unique,
        partialFilterExpression,
        expireAfterSeconds,
      } of contract.indexes) {
        schema.index(keys, {
          name,
          unique,
          ...(partialFilterExpression && { partialFilterExpression }),
          ...(expireAfterSeconds !== undefined && { expireAfterSeconds }),
        });
      }
      return [name, registry.register(name, schema)] as const;
    }),
  ) as Record<(typeof collections)[number], ReturnType<typeof registry.register>>;
}
