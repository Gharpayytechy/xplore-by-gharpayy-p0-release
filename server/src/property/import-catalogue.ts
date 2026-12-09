import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createDatabase } from "../database/connection.ts";
import { loadSchemaManifest } from "../database/schema-manifest.ts";
import { readConfig } from "../config/env.ts";
import { propertyModels } from "./models.ts";

const source = readFileSync(
  resolve(process.cwd(), "../src/features/explore/data/catalogue.ts"),
  "utf8",
);
const starts = [...source.matchAll(/\{\s*id:\s*"([^"]+)"/g)];
const blocks = starts.map(
  (match, index) =>
    [
      match[1]!,
      source.slice(match.index! + match[0].length, starts[index + 1]?.index ?? source.length),
    ] as const,
);
if (blocks.length !== 12)
  throw new Error(`Expected 12 catalogue properties, found ${blocks.length}.`);
const records = blocks.map((match) => {
  const id = match[0];
  const body = match[1];
  const value = (key: string) => body.match(new RegExp(`${key}:\\s*"([^"]*)"`))?.[1];
  const images = [
    ...body.matchAll(
      /\{\s*url:[\s\S]*?sourceUrl:\s*"([^"]+)"[\s\S]*?matchedHeading:\s*"([^"]*)"[\s\S]*?verifiedAt:\s*"([^"]+)"/g,
    ),
  ].map((image, index) => ({
    assetKey: `${id}/photo-${index + 1}`,
    alt: id,
    sourceUrl: image[1],
    matchedHeading: image[2],
    verifiedOn: image[3],
  }));
  if (images.length !== 3) throw new Error(`Expected three photographs for ${id}.`);
  return {
    publicId: id,
    name: value("name") ?? id,
    locality: value("locality") ?? "",
    sourceUrl: value("sourceUrl"),
    retrievedOn: value("retrievedAt"),
    roomOptions: [],
    publishedFacts: [],
    photos: images,
    provenance: [
      { field: "catalogue", sourceUrl: value("sourceUrl"), checkedOn: value("retrievedAt") },
    ],
    state: "Published",
    publishedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
});

const config = readConfig().database;
if (
  !config ||
  config.uri !== "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev" ||
  config.name !== "xplore_dev"
)
  throw new Error("Catalogue import requires local xplore_dev.");
const database = createDatabase(config);
try {
  await database.connect();
  const connection = database.getConnection();
  if (!connection) throw new Error("Database unavailable.");
  const models = propertyModels(connection, loadSchemaManifest());
  await connection.transaction(async (session) => {
    for (const record of records)
      await models.properties.updateOne(
        { publicId: record.publicId },
        { $set: record },
        { upsert: true, session },
      );
  });
  console.info(
    `Imported ${records.length} verified properties and ${records.reduce((sum, record) => sum + record.photos.length, 0)} photographs.`,
  );
} finally {
  await database.close();
}
