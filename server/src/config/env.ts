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

const schema = z.object({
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
  };
}
