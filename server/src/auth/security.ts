import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { z } from "zod";

export const password = z.string().min(12).max(128);
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const mobile = z
  .string()
  .trim()
  .transform((value) => (/^\d{10}$/.test(value) ? "+91" + value : value))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));
export const details = { displayName: z.string().trim().min(1).max(100), email, mobile };
/** Super Admin bootstrap: name and email required, mobile optional but E.164 when given. */
export const superAdminDetails = { ...details, mobile: mobile.optional() };
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export const secret = () => randomBytes(32).toString("base64url");
export const hashPassword = (value: string) =>
  hash(value, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (encoded: string, value: string) => verify(encoded, value);
export const day = 86_400_000;
