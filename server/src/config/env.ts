import mongoose from "mongoose";
import { isIP } from "node:net";
import { z } from "zod";

function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
  } catch {
    return false;
  }
}

function isMongoUri(value: string): boolean {
  try {
    // The driver parses the URI here without opening a connection or starting a pool.
    new mongoose.mongo.MongoClient(value);
    return true;
  } catch {
    return false;
  }
}

const schema = z
  .object({
    HOST: z
      .string()
      .refine((value) => isIP(value) !== 0)
      .default("127.0.0.1"),
    PORT: z
      .string()
      .regex(/^[0-9]+$/)
      .default("4000")
      .transform(Number)
      .pipe(z.int().min(1).max(65_535)),
    CORS_ALLOWED_ORIGINS: z
      .string()
      .default("http://localhost:8080")
      .transform((value) =>
        value.trim() === "" ? [] : value.split(",").map((origin) => origin.trim()),
      )
      .pipe(z.array(z.string().refine(isHttpOrigin)))
      .transform((origins) => new Set(origins)),
    MONGODB_URI: z.string().refine(isMongoUri).optional(),
    MONGODB_DB_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,63}$/)
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.MONGODB_URI && !value.MONGODB_DB_NAME) {
      ctx.addIssue({
        code: "custom",
        path: ["MONGODB_DB_NAME"],
        message: "Required with MONGODB_URI.",
      });
    } else if (!value.MONGODB_URI && value.MONGODB_DB_NAME) {
      ctx.addIssue({
        code: "custom",
        path: ["MONGODB_URI"],
        message: "Required with MONGODB_DB_NAME.",
      });
    }
  });

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    const keys = [...new Set(result.error.issues.map(({ path }) => path[0]))];
    throw new Error(`Invalid environment configuration (${keys.join(", ")})`);
  }

  return {
    host: result.data.HOST,
    port: result.data.PORT,
    allowedOrigins: result.data.CORS_ALLOWED_ORIGINS,
    ...(result.data.MONGODB_URI && result.data.MONGODB_DB_NAME
      ? { database: { uri: result.data.MONGODB_URI, name: result.data.MONGODB_DB_NAME } }
      : {}),
  };
}
