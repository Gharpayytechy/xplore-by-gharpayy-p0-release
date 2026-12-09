import { loadSchemaManifest } from "../database/schema-manifest.ts";
import { propertyModels } from "./models.ts";
import { readConfig } from "../config/env.ts";
import { isLocalAuthDatabase } from "../auth/storage.ts";
import { createDatabase } from "../database/connection.ts";
import { cleanPropertyMedia, filePropertyMediaStorage, propertyMediaDirectory } from "./media.ts";

const config = readConfig().database;
if (!isLocalAuthDatabase(config) || config.name !== "xplore_dev") {
  throw new Error("Property media cleanup requires local xplore_dev.");
}
const database = createDatabase(config);
try {
  if (!(await database.connect())) throw new Error("Local database unavailable.");
  const connection = database.getConnection();
  const db = connection?.db;
  if (
    !connection ||
    !db ||
    !(await db.listCollections({ name: "properties" }, { nameOnly: true }).next())
  ) {
    throw new Error("The properties collection is unavailable. Media cleanup cancelled.");
  }
  const { properties } = propertyModels(connection, loadSchemaManifest());
  await cleanPropertyMedia(filePropertyMediaStorage(propertyMediaDirectory()), async (key) =>
    Boolean(await properties.exists({ "photos.assetKey": key })),
  );
  console.info("Expired unreferenced property media checked.");
} finally {
  await database.close();
}
