import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { propertyCatalogue } from "@/features/explore/data/catalogue";
import { bundledPropertyPhoto, propertyPhotoUrl } from "@/features/explore/data/property-photos";

const photos = propertyCatalogue.flatMap((property) =>
  property.images.map((image) => ({ property, image })),
);

describe("property photo resolution", () => {
  it("resolves each imported MongoDB key to its own bundled photograph", () => {
    for (const property of propertyCatalogue) {
      property.images.forEach((photo, index) => {
        expect(bundledPropertyPhoto(property.id, `${property.id}/photo-${index + 1}`)).toBe(
          photo.url,
        );
      });
    }
    expect(bundledPropertyPhoto("bell-coed", "bellavent-coed/photo-1")).toBe("");
  });

  it("preserves the 12 distinct public import IDs and their catalogue provenance", () => {
    expect(propertyCatalogue.map(({ id }) => id).sort()).toEqual([
      "bell-coed",
      "bellavent-coed",
      "cool-coed-balcony",
      "jack-coed",
      "korve-coed",
      "sjr-affo-coed",
      "snow-luxe",
      "stanny-coed",
      "treo-coed",
      "whit-coed",
      "zexx-coed",
      "zillion-coed",
    ]);
    for (const property of propertyCatalogue) {
      expect(property.kind).toBe("property");
      expect(new URL(property.sourceUrl).origin).toMatch(/^https:\/\/(www\.)?gharpayy\.com$/);
      expect(property.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(property.images).toHaveLength(3);
      for (const image of property.images) {
        expect(new URL(image.sourceUrl).origin).toMatch(/^https:\/\/(www\.)?gharpayy\.com$/);
        expect(image.matchedHeading.trim()).not.toBe("");
        expect(image.verifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });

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
