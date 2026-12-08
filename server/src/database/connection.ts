import mongoose, { type ConnectOptions, type Connection } from "mongoose";

export interface DatabaseConfig {
  uri: string;
  name: string;
}

const options = {
  autoCreate: false,
  autoIndex: false,
  bufferCommands: false,
  minPoolSize: 0,
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 4_000,
  connectTimeoutMS: 4_000,
} satisfies ConnectOptions;

export function createDatabase(
  config: DatabaseConfig | undefined,
  createConnection: () => Connection = () => mongoose.createConnection(),
  log: (message: string) => void = console.error,
) {
  let connection: Connection | undefined;
  let opening: Promise<boolean> | undefined;
  let closing: Promise<void> | undefined;
  let checking: Promise<boolean> | undefined;

  async function dispose(current: Connection) {
    await current.destroy();
    if (connection === current) connection = undefined;
  }

  function connect(): Promise<boolean> {
    if (!config || closing) return Promise.resolve(false);
    if (opening) return opening;
    if (connection) return Promise.resolve(connection.readyState === 1);

    opening = Promise.resolve().then(async () => {
      try {
        const current = createConnection();
        connection = current;
        current.on("error", () => log("MongoDB connection error."));
        await current.openUri(config.uri, { ...options, dbName: config.name });
        return !closing && current.readyState === 1;
      } catch {
        log("MongoDB connection unavailable.");
        if (connection) {
          try {
            await dispose(connection);
          } catch {
            log("MongoDB connection could not be closed.");
          }
        }
        return false;
      } finally {
        opening = undefined;
      }
    });
    return opening;
  }

  function isReady(): Promise<boolean> {
    const current = connection;
    const db = current?.db;
    if (closing || current?.readyState !== 1 || !db) return Promise.resolve(false);
    checking ??= (async () => {
      try {
        await db.command({ ping: 1 }, { timeoutMS: 1_000 });
        return !closing && connection === current && current.readyState === 1;
      } catch {
        return false;
      }
    })().finally(() => {
      checking = undefined;
    });
    return checking;
  }

  function close(): Promise<void> {
    closing ??= (async () => {
      await opening;
      if (connection) {
        try {
          await dispose(connection);
        } catch {
          throw new Error("MongoDB connection could not be closed.");
        }
      }
    })();
    return closing;
  }

  return { connect, isReady, close, getConnection: () => connection };
}
