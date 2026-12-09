import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { HttpError } from "../http/responses.ts";

export const propertyMediaDirectory = () =>
  resolve(process.env["XPLORE_PROPERTY_MEDIA_DIR"] || ".property-media");

export const maxPhotoBytes = 6 * 1024 * 1024;
const maxPixels = 24_000_000;
const draftLifetime = 24 * 60 * 60 * 1000;
const keyPattern = /^([a-f0-9]{32})-(\d{13})-([a-f0-9-]{36})\.webp$/;
const stagingSecret = process.env["XPLORE_PROPERTY_STAGING_SECRET"] || randomBytes(32);
const stagingNamespace = (propertyId: string, actorId: string) =>
  createHmac("sha256", stagingSecret).update(`${propertyId}:${actorId}`).digest("hex").slice(0, 32);
const formats = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };

export interface PropertyMediaStorage {
  write(key: string, bytes: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  list(): AsyncIterable<string>;
  remove(key: string): Promise<void>;
}

export function filePropertyMediaStorage(directory: string): PropertyMediaStorage {
  const path = (key: string) => {
    if (!keyPattern.test(key)) throw new HttpError("NOT_FOUND");
    return resolve(directory, key);
  };
  return {
    async write(key, bytes) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(path(key), bytes, { flag: "wx", mode: 0o600 });
    },
    read: (key) => readFile(path(key)),
    async *list() {
      const files = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      yield* files.filter((key) => keyPattern.test(key));
    },
    remove: async (key) => {
      await unlink(path(key)).catch((error: NodeJS.ErrnoException) => {
        if (error.code !== "ENOENT") throw error;
      });
    },
  };
}

export const uploadAssetKey = (propertyId: string, actorId: string) =>
  `${stagingNamespace(propertyId, actorId)}-${Date.now()}-${randomUUID()}.webp`;

export function isStagedFor(key: string, propertyId: string, actorId: string) {
  const match = key.match(keyPattern);
  return (
    match?.[1] === stagingNamespace(propertyId, actorId) &&
    Date.now() - Number(match[2]) < draftLifetime
  );
}

export async function readPropertyImage(storage: PropertyMediaStorage, key: string) {
  try {
    return await storage.read(key);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new HttpError("NOT_FOUND");
    throw error;
  }
}

export async function encodePropertyImage(bytes: Buffer, contentType: string) {
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > maxPhotoBytes) {
    throw new HttpError("INVALID_BODY", "Upload a non-empty image up to 6 MB.");
  }
  const format = formats[contentType.split(";")[0]?.trim().toLowerCase() as keyof typeof formats];
  if (!format) throw new HttpError("UNSUPPORTED_MEDIA_TYPE");
  try {
    const image = sharp(bytes, { limitInputPixels: maxPixels, failOn: "warning" });
    const info = await image.metadata();
    if (
      info.format !== format ||
      !info.width ||
      !info.height ||
      info.width > 8000 ||
      info.height > 8000 ||
      (info.pages ?? 1) !== 1
    ) {
      throw new Error("Invalid image format or dimensions");
    }
    return await image
      .rotate()
      .resize(2400, 2400, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    throw new HttpError("INVALID_BODY", "Image content, dimensions, or format failed validation.");
  }
}

// Staged keys become ineligible for attachment a full day before cleanup.
export async function cleanPropertyMedia(
  storage: PropertyMediaStorage,
  isReferenced: (key: string) => Promise<boolean>,
) {
  for await (const key of storage.list()) {
    const timestamp = Number(key.match(keyPattern)?.[2]);
    if (Date.now() - timestamp > 2 * draftLifetime && !(await isReferenced(key))) {
      await storage.remove(key);
    }
  }
}
