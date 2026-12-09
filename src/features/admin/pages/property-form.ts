import { apiBase, type PublicProperty, type PropertyPhoto } from "@/features/auth/api";
import { bundledPropertyPhoto } from "@/features/explore/data/property-photos";

export type Photo = PropertyPhoto & { rightsConfirmed?: true; approvedAt?: string };
export type Property = Omit<PublicProperty, "photos"> & {
  _id: string;
  revision: number;
  state: "Draft" | "Review" | "Published";
  photos: Photo[];
  provenance: Array<{ field: string; sourceUrl: string; checkedOn: string; note?: string }>;
  verification?: {
    origin: "imported" | "manual";
    verifiedByUserId?: string;
    verifiedAt?: string;
  };
};
export const propertyNotes = [
  ["amenityNotes", "Amenity notes"],
  ["houseRules", "House rules"],
  ["policy", "Property policy"],
  ["depositTerms", "Deposit terms"],
  ["cancellationTerms", "Cancellation terms"],
] as const;

export const propertyCategories = ["PG", "Co-living", "Apartment", "Hostel"] as const;
export const amenityOptions = [
  ["Wi-Fi", "Wifi"],
  ["Food", "Utensils"],
  ["Laundry", "WashingMachine"],
  ["AC", "Snowflake"],
  ["Parking", "Car"],
  ["Housekeeping", "Sparkles"],
  ["CCTV", "Cctv"],
  ["Lift", "ArrowUpDown"],
  ["Gym", "Dumbbell"],
  ["Attached bathroom", "Bath"],
  ["Hot water", "Droplets"],
] as const;
export const policyChoices = {
  houseRules: ["No specific rules", "Quiet hours apply", "Guests allowed with notice"],
  policy: ["Flexible property policy", "Resident-only property", "Managed property policy"],
  depositTerms: [
    "Confirm deposit with Gharpayy",
    "Refundable deposit applies",
    "No deposit stated",
  ],
  cancellationTerms: [
    "Confirm cancellation with Gharpayy",
    "Flexible cancellation",
    "Fixed cancellation terms",
  ],
} as const;

export const evidenceFields = [
  ["catalogue", "Catalogue record"],
  ["name", "Property name"],
  ["locality", "Locality"],
  ["landmark", "Landmark"],
  ["monthlyTier", "Monthly tier"],
  ["roomOptions", "Room types"],
  ["publishedFacts", "Property facts"],
  ["publishedStayMonths", "Stay duration guidance"],
  ["monthlyBand", "Monthly price guidance"],
  ...propertyNotes,
] as const;

const fromPaise = (value?: string) => {
  if (value === undefined) return "";
  const amount = BigInt(value);
  return `${amount / 100n}.${String(amount % 100n).padStart(2, "0")}`;
};
const toPaise = (value: string) => {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) return NaN;
  const [whole = "", fraction = ""] = value.split(".");
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0")));
};

export function propertyDraft(property?: Property) {
  const categoryFact = property?.publishedFacts.find((fact) => fact.startsWith("Category: "));
  const category = categoryFact?.slice("Category: ".length) ?? "";
  const amenityFacts = new Set(
    property?.publishedFacts
      .filter((fact) => fact.startsWith("Amenity: "))
      .map((fact) => fact.slice("Amenity: ".length)) ?? [],
  );
  const additionalAmenities =
    property?.publishedFacts
      .find((fact) => fact.startsWith("Amenities: "))
      ?.slice("Amenities: ".length) ?? "";
  return {
    name: property?.name ?? "",
    locality: property?.locality ?? "",
    zone: property?.zone ?? "",
    landmark: property?.landmark ?? "",
    monthlyTier: property?.monthlyTier ?? "",
    roomOptions: property?.roomOptions ?? [],
    publishedFacts: property?.publishedFacts ?? [],
    category,
    amenities: [...amenityFacts],
    additionalAmenities,
    minimumStay: property?.publishedStayMonths?.min?.toString() ?? "",
    maximumStay: property?.publishedStayMonths?.max?.toString() ?? "",
    minimumPrice: fromPaise(property?.monthlyBand?.minPaise),
    maximumPrice: fromPaise(property?.monthlyBand?.maxPaise),
    amenityNotes: property?.amenityNotes ?? "",
    houseRules: property?.houseRules ?? "",
    policy: property?.policy ?? "",
    depositTerms: property?.depositTerms ?? "",
    cancellationTerms: property?.cancellationTerms ?? "",
    policyDetails: "",
    sourceUrl: property?.sourceUrl ?? "",
    retrievedOn: property?.retrievedOn ?? "",
    photos: property?.photos ?? [],
    provenance: property?.provenance ?? [],
    verificationOrigin:
      property?.verification?.origin ?? (property?.sourceUrl ? "imported" : "manual"),
  };
}
export type PropertyDraft = ReturnType<typeof propertyDraft>;

export function propertyPayload(draft: PropertyDraft, editing?: Property) {
  const {
    minimumStay,
    maximumStay,
    minimumPrice,
    maximumPrice,
    photos,
    provenance,
    category,
    amenities,
    additionalAmenities,
    policyDetails,
    verificationOrigin: _verificationOrigin,
    ...text
  } = draft;
  if (!text.name.trim() || !text.locality.trim())
    throw new Error("Enter a name and select a locality.");
  const stay =
    minimumStay || maximumStay ? { min: Number(minimumStay), max: Number(maximumStay) } : null;
  const band =
    minimumPrice || maximumPrice
      ? { minPaise: toPaise(minimumPrice), maxPaise: toPaise(maximumPrice) }
      : null;
  if (
    stay &&
    (!Number.isInteger(stay.min) ||
      !Number.isInteger(stay.max) ||
      stay.min < 1 ||
      stay.min > stay.max)
  )
    throw new Error("Enter two positive, ordered stay durations.");
  if (
    band &&
    (!Number.isSafeInteger(band.minPaise) ||
      !Number.isSafeInteger(band.maxPaise) ||
      band.minPaise > band.maxPaise)
  )
    throw new Error("Enter two ordered INR amounts with up to two decimal places.");
  if (photos.some((photo) => !photo.alt.trim()))
    throw new Error("Enter alt text for each gallery image.");
  const legacyFacts = draft.publishedFacts.filter(
    (fact) => !fact.startsWith("Category: ") && !fact.startsWith("Amenity: "),
  );
  const publishedFacts = [
    ...(category ? [`Category: ${category}`] : []),
    ...amenities.map((amenity) => `Amenity: ${amenity}`),
    ...(additionalAmenities.trim() ? [`Amenities: ${additionalAmenities.trim()}`] : []),
    ...legacyFacts,
  ];
  const values = Object.fromEntries(
    Object.entries(text).map(([key, value]) => [
      key,
      typeof value === "string"
        ? value.trim() || null
        : value.map((entry) => entry.trim()).filter(Boolean),
    ]),
  );
  return {
    ...values,
    ...(policyDetails.trim() && {
      policy: [draft.policy, policyDetails.trim()].filter(Boolean).join("\n"),
    }),
    publishedFacts,
    publishedStayMonths: stay,
    monthlyBand: band,
    provenance: provenance.map(({ field, sourceUrl, checkedOn, note }) => ({
      field,
      sourceUrl,
      checkedOn,
      ...(note?.trim() && { note: note.trim() }),
    })),
    ...(editing && {
      revision: editing.revision,
      photos: photos.map(({ assetKey, alt, rightsConfirmed }) => ({
        assetKey,
        alt,
        rightsConfirmed,
      })),
    }),
  };
}

export function staffPhotoUrl(property: Property, photo: Photo) {
  if (photo.origin === "uploaded") {
    return `${apiBase()}/staff/properties/${property._id}/photos/${encodeURIComponent(photo.assetKey)}`;
  }
  return bundledPropertyPhoto(property.publicId, photo.assetKey) || photo.sourceUrl || "";
}

export function uploadPhoto(property: Property, file: File, progress: (value: number) => void) {
  return new Promise<{ assetKey: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${apiBase()}/staff/properties/${property._id}/photos`);
    request.withCredentials = true;
    request.responseType = "json";
    request.setRequestHeader("Content-Type", file.type);
    request.setRequestHeader("X-Xplore-CSRF", "1");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable)
        progress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    request.onload = () => {
      if (request.status === 200 && request.response?.data?.assetKey)
        resolve(request.response.data);
      else reject(new Error(request.response?.error?.message ?? "Image upload failed."));
    };
    request.onerror = () =>
      reject(new Error("Image upload failed. Check your connection and try again."));
    request.ontimeout = () => reject(new Error("Image upload timed out."));
    request.timeout = 60_000;
    request.send(file);
  });
}
