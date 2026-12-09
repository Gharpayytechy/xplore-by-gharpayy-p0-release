import { z } from "zod";

const label = (max: number) => z.string().trim().min(1).max(max);
export const httpsSource = z
  .url()
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  });
export const sourcedPhoto = z.strictObject({
  assetKey: label(240),
  alt: label(300),
  sourceUrl: httpsSource,
  matchedHeading: label(500),
  verifiedOn: z.iso.date(),
});
const distinct = (maxItems: number, maxLength: number) =>
  z
    .array(label(maxLength))
    .max(maxItems)
    .refine(
      (values) => new Set(values.map((value) => value.toLowerCase())).size === values.length,
      "Values must be distinct.",
    );
const positiveMonth = z.number().int().min(1).max(2147483647);
const paise = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

export const propertyInput = z.strictObject({
  name: label(200),
  locality: label(120),
  zone: label(120).nullable().optional(),
  landmark: label(200).nullable().optional(),
  monthlyTier: label(80).nullable().optional(),
  roomOptions: distinct(20, 80).optional(),
  publishedFacts: distinct(40, 200).optional(),
  publishedStayMonths: z
    .strictObject({ min: positiveMonth, max: positiveMonth })
    .refine(({ min, max }) => min <= max)
    .nullable()
    .optional(),
  monthlyBand: z
    .strictObject({ minPaise: paise, maxPaise: paise })
    .refine(({ minPaise, maxPaise }) => minPaise <= maxPaise)
    .nullable()
    .optional(),
  amenityNotes: label(4000).nullable().optional(),
  houseRules: label(4000).nullable().optional(),
  policy: label(4000).nullable().optional(),
  depositTerms: label(4000).nullable().optional(),
  cancellationTerms: label(4000).nullable().optional(),
  sourceUrl: httpsSource.nullable().optional(),
  retrievedOn: z.iso.date().nullable().optional(),
  photos: z
    .array(
      z.strictObject({
        assetKey: label(240),
        alt: label(300),
        rightsConfirmed: z.literal(true).optional(),
      }),
    )
    .max(20)
    .refine((items) => new Set(items.map(({ assetKey }) => assetKey)).size === items.length)
    .optional(),
  provenance: z
    .array(
      z.strictObject({
        field: z.enum([
          "catalogue",
          "name",
          "locality",
          "landmark",
          "monthlyTier",
          "roomOptions",
          "publishedFacts",
          "publishedStayMonths",
          "monthlyBand",
          "amenityNotes",
          "houseRules",
          "policy",
          "depositTerms",
          "cancellationTerms",
        ]),
        sourceUrl: httpsSource,
        checkedOn: z.iso.date(),
        note: label(1000).optional(),
      }),
    )
    .max(80)
    .refine((items) => new Set(items.map(({ field }) => field)).size === items.length)
    .optional(),
});

export const propertyRevision = z.number().int().positive();
export const propertySlug = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90)
    .replace(/-$/g, "") || "property";
