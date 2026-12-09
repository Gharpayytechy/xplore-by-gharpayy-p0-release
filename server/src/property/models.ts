import { Schema, type Connection, type Types } from "mongoose";
import { createModelRegistry } from "../database/model-registry.ts";
import { persistentSchemaOptions } from "../database/schema-contract.ts";
import type { SchemaManifest } from "../database/schema-manifest.ts";

export const propertyCollections = ["properties", "property_ownerships", "units"] as const;

const photo = new Schema(
  {
    assetKey: { type: String, required: true },
    alt: { type: String, required: true },
    origin: { type: String, enum: ["sourced", "uploaded"] },
    sourceUrl: String,
    matchedHeading: String,
    verifiedOn: String,
    rightsConfirmedByUserId: Schema.Types.ObjectId,
    rightsConfirmedAt: Date,
    approvedByUserId: Schema.Types.ObjectId,
    approvedAt: Date,
  },
  { ...persistentSchemaOptions, _id: false },
);
photo.pre("validate", function () {
  const source = [this.sourceUrl, this.matchedHeading, this.verifiedOn];
  const rights = [this.rightsConfirmedByUserId, this.rightsConfirmedAt];
  const approval = [this.approvedByUserId, this.approvedAt];
  const valid =
    this.origin === "uploaded"
      ? source.every((value) => value === undefined) &&
        rights.every(Boolean) &&
        Boolean(approval[0]) === Boolean(approval[1])
      : source.every(Boolean) && [...rights, ...approval].every((value) => value === undefined);
  if (!valid) this.invalidate("origin", "Photo provenance must match the asset origin.");
});

const provenance = new Schema(
  {
    field: { type: String, required: true },
    sourceUrl: { type: String, required: true },
    checkedOn: { type: String, required: true },
    note: String,
  },
  { ...persistentSchemaOptions, _id: false },
);

export function propertyModels(connection: Connection, manifest: SchemaManifest) {
  const registry = createModelRegistry(connection, manifest);
  const properties = new Schema(
    {
      revision: { type: Schema.Types.Int32, required: true, default: 1 },
      archived: { type: Boolean, required: true, default: false },
      publicId: { type: String, required: true, immutable: true },
      name: { type: String, required: true },
      locality: { type: String, required: true },
      zone: String,
      landmark: String,
      monthlyTier: String,
      roomOptions: { type: [String], required: true, default: [] },
      publishedFacts: { type: [String], required: true, default: [] },
      publishedStayMonths: { min: Schema.Types.Int32, max: Schema.Types.Int32 },
      monthlyBand: { minPaise: Schema.Types.BigInt, maxPaise: Schema.Types.BigInt },
      amenityNotes: String,
      houseRules: String,
      policy: String,
      depositTerms: String,
      cancellationTerms: String,
      sourceUrl: String,
      retrievedOn: String,
      verification: {
        origin: { type: String, enum: ["imported", "manual"], default: "imported" },
        verifiedByUserId: { type: Schema.Types.ObjectId },
        verifiedAt: Date,
      },
      photos: { type: [photo], required: true, default: [] },
      provenance: { type: [provenance], required: true, default: [] },
      state: {
        type: String,
        required: true,
        enum: ["Draft", "Review", "Published"],
        default: "Draft",
      },
      publishedAt: Date,
      createdAt: { type: Date, required: true, immutable: true },
      updatedAt: { type: Date, required: true },
    },
    { ...persistentSchemaOptions, timestamps: true },
  );
  properties.index({ publicId: 1 }, { name: "public_id_unique", unique: true });
  properties.index(
    { state: 1, archived: 1, locality: 1, name: 1, _id: 1 },
    { name: "published_list" },
  );
  const ownerships = new Schema(
    {
      revision: { type: Schema.Types.Int32, required: true, default: 1 },
      archived: { type: Boolean, required: true, default: false },
      propertyId: { type: Schema.Types.ObjectId, required: true, immutable: true },
      ownerUserId: Schema.Types.ObjectId,
      onboardingAlias: String,
      onboardingContact: { type: String, select: false },
      onboardingStatus: {
        type: String,
        required: true,
        enum: ["New", "Review", "Ready"],
        default: "New",
      },
      checks: {
        agreement: { type: Boolean, required: true, default: false },
        identity: { type: Boolean, required: true, default: false },
        photos: { type: Boolean, required: true, default: false },
        terms: { type: Boolean, required: true, default: false },
      },
      accessStatus: {
        type: String,
        required: true,
        enum: ["None", "Active", "Revoked"],
        default: "None",
      },
      grantedByUserId: { type: Schema.Types.ObjectId, immutable: true },
      grantedAt: { type: Date, immutable: true },
      revokedAt: Date,
      createdAt: { type: Date, required: true, immutable: true },
      updatedAt: { type: Date, required: true },
    },
    { ...persistentSchemaOptions, timestamps: true },
  );
  ownerships.index(
    { propertyId: 1, archived: 1, onboardingStatus: 1 },
    { name: "property_onboarding" },
  );
  ownerships.index(
    { ownerUserId: 1, propertyId: 1 },
    {
      name: "live_owner_property_unique",
      unique: true,
      partialFilterExpression: {
        archived: false,
        ownerUserId: { $exists: true },
        accessStatus: { $in: ["None", "Active"] },
      },
    },
  );
  const units = new Schema(
    {
      revision: { type: Schema.Types.Int32, required: true, default: 1 },
      archived: { type: Boolean, required: true, default: false },
      propertyId: { type: Schema.Types.ObjectId, required: true, immutable: true },
      code: { type: String, required: true, immutable: true },
      name: { type: String, required: true },
      roomType: { type: String, required: true },
      kind: { type: String, required: true, enum: ["Room", "Bed"] },
      capacity: { type: Schema.Types.Int32, required: true },
      parentUnitId: Schema.Types.ObjectId,
      sellable: { type: Boolean, required: true, default: true },
      createdAt: { type: Date, required: true, immutable: true },
      updatedAt: { type: Date, required: true },
    },
    { ...persistentSchemaOptions, timestamps: true },
  );
  units.index({ propertyId: 1, code: 1 }, { name: "property_code_unique", unique: true });
  units.index({ propertyId: 1, archived: 1, roomType: 1 }, { name: "property_rooms" });
  units.index({ parentUnitId: 1 }, { name: "parent_unit" });
  for (const schema of [properties, ownerships, units]) {
    schema.path("createdAt").required(true);
    schema.path("updatedAt").required(true);
  }
  return {
    properties: registry.register("properties", properties),
    property_ownerships: registry.register("property_ownerships", ownerships),
    units: registry.register("units", units),
  };
}

export function propertyStorage(manifest: SchemaManifest) {
  const shape = (name: (typeof propertyCollections)[number]) => {
    const fields = manifest.collections[name].fields;
    const root: Record<string, unknown> = {
      bsonType: "object",
      additionalProperties: false,
      properties: {},
    };
    const properties = root.properties as Record<string, unknown>;
    properties._id = { bsonType: "objectId" };
    for (const [path, field] of Object.entries(fields)) {
      if (path === "_id" || path.includes("[].")) continue;
      const [key, nested] = path.split(".");
      let target = properties;
      if (nested) {
        const parent = (properties[key!] ??= {
          bsonType: "object",
          additionalProperties: false,
          properties: {},
        }) as { properties?: Record<string, unknown> };
        parent.properties ??= {};
        target = parent.properties;
      }
      target[nested ?? key!] = {
        bsonType: field.bsonType,
        ...(field.enum && { enum: field.enum }),
      };
    }
    for (const arrayName of ["photos", "provenance"] as const) {
      if (!fields[`${arrayName}[].field`] && !fields[`${arrayName}[].assetKey`]) continue;
      const itemFields = Object.entries(fields).filter(([key]) =>
        key.startsWith(`${arrayName}[].`),
      );
      const itemProperties = Object.fromEntries(
        itemFields.map(([key, field]) => [
          key.split(".").at(-1),
          { bsonType: field.bsonType, ...(field.enum && { enum: field.enum }) },
        ]),
      );
      const required = itemFields
        .filter(([, field]) => field.required === true)
        .map(([key]) => key.split(".").at(-1)!);
      const select = (...keys: string[]) =>
        Object.fromEntries(keys.map((key) => [key, itemProperties[key]]));
      const base = select("assetKey", "alt");
      const photoShape = (properties: Record<string, unknown>, required: string[]) => ({
        bsonType: "object",
        additionalProperties: false,
        properties,
        required,
      });
      const sourced = ["sourceUrl", "matchedHeading", "verifiedOn"];
      const rights = ["rightsConfirmedByUserId", "rightsConfirmedAt"];
      const approval = ["approvedByUserId", "approvedAt"];
      const uploaded = { ...base, ...select(...rights), origin: { enum: ["uploaded"] } };
      (properties[arrayName] as Record<string, unknown>).items =
        arrayName === "photos"
          ? {
              oneOf: [
                photoShape({ ...base, ...select(...sourced), origin: { enum: ["sourced"] } }, [
                  ...required,
                  ...sourced,
                ]),
                photoShape(uploaded, [...required, "origin", ...rights]),
                photoShape({ ...uploaded, ...select(...approval) }, [
                  ...required,
                  "origin",
                  ...rights,
                  ...approval,
                ]),
              ],
            }
          : photoShape(itemProperties, required);
    }
    root.required = Object.entries(fields)
      .filter(([key, field]) => !key.includes(".") && field.required === true)
      .map(([key]) => key);
    return { $jsonSchema: root };
  };
  return propertyCollections.map((name) => ({
    name,
    validator: shape(name),
    indexes: manifest.collections[name].indexes,
  }));
}

export type PropertyId = Types.ObjectId;
