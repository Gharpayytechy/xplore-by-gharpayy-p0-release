/**
 * Local copies of the official Gharpayy property photographs, one folder per
 * catalogue property id: src/assets/properties/<property-id>/photo-<n>.webp,
 * where <n> is the file number of the photo's recorded official sourceUrl.
 * Each file is a WebP re-encode of that exact source image. Lovable-hosted
 * asset URLs only resolve on Lovable, so the catalogue must not depend on them.
 */
const files = import.meta.glob<string>("../../../assets/properties/*/photo-*.webp", {
  eager: true,
  import: "default",
});

const byKey = new Map(
  Object.entries(files).map(([path, url]) => {
    const [, id, n] = path.match(/properties\/([^/]+)\/photo-(\d+)\.webp$/) ?? [];
    return [`${id}/${n}`, url] as const;
  }),
);

/**
 * URL of a property's local photograph, or "" when no local copy exists
 * (the photo component then shows its unavailable-photo fallback).
 */
export function propertyPhotoUrl(propertyId: string, photoNumber: number): string {
  return byKey.get(`${propertyId}/${photoNumber}`) ?? "";
}

/** MongoDB preserves the importer's property-scoped photo keys. */
export function bundledPropertyPhoto(publicId: string, assetKey: string): string {
  const match = assetKey.match(/^([^/]+)\/photo-(\d+)$/);
  return match?.[1] === publicId ? propertyPhotoUrl(publicId, Number(match[2])) : "";
}
