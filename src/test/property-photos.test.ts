import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { propertyCatalogue } from "@/features/explore/data/catalogue";
import { propertyPhotoUrl } from "@/features/explore/data/property-photos";

const photos = propertyCatalogue.flatMap((property) =>
  property.images.map((image) => ({ property, image })),
);

describe("property photo resolution", () => {
  it("resolves every catalogue photo to a bundled local asset", () => {
    expect(photos).toHaveLength(36);
    for (const { property, image } of photos) {
      expect(image.url, `${property.id} ${image.sourceUrl}`).not.toBe("");
      expect(image.url).not.toMatch(/__l5e|^https?:/);
      expect(image.url).toContain(`/properties/${property.id}/`);
    }
  });

  it("maps each photo to the file number of its official source", () => {
    for (const { property, image } of photos) {
      const n = image.sourceUrl.match(/\/(\d+)\.\w+$/)?.[1];
      expect(image.url).toMatch(new RegExp(`/properties/${property.id}/photo-${n}\\.webp`));
      const file = path.resolve(__dirname, `../assets/properties/${property.id}/photo-${n}.webp`);
      expect(existsSync(file), file).toBe(true);
    }
  });

  it("never shares a photograph between properties", () => {
    const urls = photos.map(({ image }) => image.url);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("returns an empty string for unknown photos so the fallback renders", () => {
    expect(propertyPhotoUrl("not-a-property", 1)).toBe("");
    expect(propertyPhotoUrl("bellavent-coed", 99)).toBe("");
  });
});
