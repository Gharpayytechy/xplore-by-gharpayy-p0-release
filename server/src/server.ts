import { createServer } from "node:http";
import { createApp } from "./app.ts";
import { readConfig } from "./config/env.ts";

function start() {
  let config: ReturnType<typeof readConfig>;
  try {
    config = readConfig();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Invalid environment configuration.");
    process.exitCode = 1;
    return;
  }

  const server = createServer(createApp(config.allowedOrigins));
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
  });

  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;

    const deadline = setTimeout(() => {
      console.error("Backend shutdown deadline exceeded.");
      server.closeAllConnections();
      process.exitCode = 1;
    }, 10_000);
    deadline.unref();

    server.close((error) => {
      clearTimeout(deadline);
      if (error) process.exitCode = 1;
    });
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start();
