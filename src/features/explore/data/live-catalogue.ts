import { useQuery } from "@tanstack/react-query";
import { apiBase, catalogue, type PublicProperty } from "@/features/auth/api";
import { bundledPropertyPhoto } from "./property-photos";
import type { Stay } from "../domain/inventory";

export const propertyCatalogueKey = ["published-properties"] as const;

function propertyToStay(property: PublicProperty): Stay {
  const { monthlyBand, publishedStayMonths } = property;
  const min = Number(monthlyBand?.minPaise);
  const max = Number(monthlyBand?.maxPaise);
  return {
    ...property,
    id: property.publicId,
    kind: "property",
    sourceUrl: property.sourceUrl ?? "",
    retrievedAt: property.retrievedOn ?? "",
    publishedStayMonths:
      publishedStayMonths?.min && publishedStayMonths?.max
        ? [publishedStayMonths.min, publishedStayMonths.max]
        : null,
    monthlyBand:
      Number.isSafeInteger(min) && Number.isSafeInteger(max) && min >= 0 && min <= max
        ? [min / 100, max / 100]
        : null,
    images: property.photos.map((photo) => ({
      url:
        photo.origin === "uploaded"
          ? `${apiBase()}/catalogue/${encodeURIComponent(property.publicId)}/media/${encodeURIComponent(photo.assetKey)}`
          : bundledPropertyPhoto(property.publicId, photo.assetKey) || photo.sourceUrl || "",
      alt: photo.alt,
      origin: photo.origin ?? "sourced",
      ...(photo.sourceUrl && { sourceUrl: photo.sourceUrl }),
      ...(photo.matchedHeading && { matchedHeading: photo.matchedHeading }),
      ...(photo.verifiedOn && { verifiedAt: photo.verifiedOn }),
    })),
  };
}

export function usePublishedProperties() {
  const query = useQuery({
    queryKey: propertyCatalogueKey,
    queryFn: async () => (await catalogue()).properties.map(propertyToStay),
    enabled: typeof window !== "undefined",
    refetchInterval: 30_000,
    retry: 1,
  });
  return { ...query, properties: query.isError ? [] : (query.data ?? []) };
}
