import { createServer } from "node:http";
import { createAuthRouter } from "./auth/routes.ts";
import { isLocalAuthDatabase } from "./auth/storage.ts";
import { createApp } from "./app.ts";
import { readConfig } from "./config/env.ts";
import { createDatabase } from "./database/connection.ts";
import { loadSchemaManifest } from "./database/schema-manifest.ts";

function start() {
  let config: ReturnType<typeof readConfig>;
  let manifest: ReturnType<typeof loadSchemaManifest>;
  try {
    config = readConfig();
    manifest = loadSchemaManifest();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid backend configuration.");
    process.exitCode = 1;
    return;
  }

  const database = createDatabase(config.database);
  let stopping = false;
  const server = createServer(
    createApp(
      config.allowedOrigins,
      console.info,
      () => !stopping && database.isReady(),
      createAuthRouter(
        () => (isLocalAuthDatabase(config.database) ? database.getConnection() : undefined),
        manifest,
        config.allowedOrigins,
      ),
    ),
  );
  server.on("error", (error: NodeJS.ErrnoException) => {
    console.error(
      error.code === "EADDRINUSE"
        ? "The backend port is already in use."
        : "The backend server failed.",
    );
    process.exitCode = 1;
  });

  server.listen(config.port, config.host, () => {
    console.info(`Backend API listening on port ${config.port}`);
    void database.connect();
  });

  function shutdown() {
    if (stopping) return;
    stopping = true;

    const deadline = setTimeout(() => {
      console.error("Backend shutdown deadline exceeded.");
      server.closeAllConnections();
      process.exit(1);
    }, 10_000);
    deadline.unref();

    server.close((error) => {
      if (error) process.exitCode = 1;
      void database
        .close()
        .catch(() => {
          console.error("MongoDB connection could not be closed.");
          process.exitCode = 1;
        })
        .finally(() => clearTimeout(deadline));
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
