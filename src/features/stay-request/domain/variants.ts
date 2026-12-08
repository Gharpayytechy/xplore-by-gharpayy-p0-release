import { officialContactUrl } from "@/config/public-handoffs";
import { type Requirement, utmKeys } from "@/features/stay-request/domain/requirement";

export const stayHereVariants = [
  {
    id: "quick",
    path: "/stay-here/quick",
    name: "Quick",
    title: "Quick furnished stay request",
    summary: "A few compact fields above the fold and a sticky WhatsApp button.",
  },
  {
    id: "concierge",
    path: "/stay-here/concierge",
    name: "Concierge",
    title: "Plan your stay step by step",
    summary: "One question at a time, with skip and back.",
  },
  {
    id: "lifestyle",
    path: "/stay-here/lifestyle",
    name: "Lifestyle",
    title: "Furnished living in Bengaluru",
    summary:
      "Editorial benefits, amenities, low-deposit options and personas with a prominent form.",
  },
  {
    id: "guild",
    path: "/stay-here/guild",
    name: "Guild",
    title: "Tap what you need — chat on WhatsApp",
    summary: "Button-first intent menu that opens an editable WhatsApp message.",
  },
] as const;

export type VariantId =
  | (typeof stayHereVariants)[number]["id"]
  | "stay-request"
  | "explore-no-fit"
  | "persona"
  | "relocate"
  | "corporate";

export interface Intent {
  id: string;
  label: string;
  kind: "purpose" | "stay";
  purpose?: string;
  preset?: Partial<Requirement>;
}

export const purposeIntents: Intent[] = [
  {
    id: "joining-work",
    label: "Joining work / new job",
    kind: "purpose",
    purpose: "relocating-employee",
  },
  { id: "job-search", label: "Interview / job search", kind: "purpose", purpose: "job-search" },
  { id: "student", label: "Student / internship", kind: "purpose", purpose: "internship" },
  { id: "family", label: "Family stay", kind: "purpose", purpose: "family-visit" },
  { id: "shifting", label: "Shifting / house hunting", kind: "purpose", purpose: "house-hunting" },
  { id: "business", label: "Business / work trip", kind: "purpose", purpose: "business-travel" },
  { id: "remote", label: "Remote work", kind: "purpose", purpose: "remote-work" },
  { id: "other", label: "Something else", kind: "purpose", purpose: "other" },
];

export const stayIntents: Intent[] = [
  { id: "girls", label: "Girls’ stay", kind: "stay", preset: { category: "Girls / women-only" } },
  { id: "boys", label: "Boys’ stay", kind: "stay", preset: { category: "Boys / men-only" } },
  { id: "coliving", label: "Co-living", kind: "stay", preset: { category: "Co-living" } },
  { id: "private", label: "Private room", kind: "stay", preset: { accommodation: "Private room" } },
  { id: "shared", label: "Shared room", kind: "stay", preset: { accommodation: "Shared room" } },
  { id: "studio", label: "Studio", kind: "stay", preset: { accommodation: "Studio" } },
  { id: "1bhk", label: "1 BHK", kind: "stay", preset: { accommodation: "1 BHK" } },
  { id: "2bhk", label: "2 BHK", kind: "stay", preset: { accommodation: "2 BHK" } },
  {
    id: "3bhk",
    label: "3 BHK",
    kind: "stay",
    preset: { accommodation: "3 BHK / entire apartment" },
  },
  { id: "low-deposit", label: "Low-deposit options", kind: "stay", preset: { lowDeposit: true } },
];

export const allIntents = [...purposeIntents, ...stayIntents];

const wa = (text: string) => `${officialContactUrl}${encodeURIComponent(text)}`;

const utmLines = (utm: Partial<Record<string, string>>) =>
  utmKeys.filter((k) => utm[k]).map((k) => `${k}: ${utm[k]}`);

/** "Skip & chat": no fields, just a short contextual greeting. */
export function buildChatText(
  variant: VariantId,
  utm: Partial<Record<string, string>> = {},
  intent?: Intent,
) {
  return [
    "Hi Gharpayy! I’m looking for an xplore furnished stay in Bengaluru" +
      (intent ? ` — ${intent.label}.` : "."),
    "Can you help me?",
    "",
    `Channel: xplore stay-here · ${variant}`,
    ...utmLines(utm),
  ].join("\n");
}

export const buildChatUrl = (
  variant: VariantId,
  utm: Partial<Record<string, string>> = {},
  intent?: Intent,
) => wa(buildChatText(variant, utm, intent));

export const placeholderNote = "Fill in the [brackets] or delete any line — all are optional.";

/** Editable template. Bracketed placeholders are intentionally blank; they are never presented as validated answers. */
export function buildIntentTemplate(
  intent: Intent,
  variant: VariantId,
  utm: Partial<Record<string, string>> = {},
) {
  const p = intent.preset ?? {};
  return [
    "Hi Gharpayy! I’m interested in an xplore stay.",
    "",
    `STAY REQUEST — ${intent.label}`,
    "Area / landmark: [your area or “not sure”]",
    "Check-in: [date or “flexible”]",
    "Nights (5–28): [e.g. 7, 14 or 28 = 1 month]",
    "Guests: [number]",
    "Daily budget: [₹600–800 / ₹800–1,000 / ₹1,000–1,200 / below ₹600 / above ₹1,200 / flexible] [per room/bed or whole group]",
    `Stay type: ${p.category ?? p.accommodation ?? "[girls / boys / co-living / private / shared / studio / BHK]"}`,
    "Amenities I need: [optional]",
    `Deposit: ${p.lowDeposit ? "Low-deposit options preferred" : "[optional — e.g. low deposit preferred]"}`,
    "",
    placeholderNote,
    `Channel: xplore stay-here · ${variant}`,
    ...utmLines(utm),
    "",
    "Please confirm availability and the complete stay price.",
  ].join("\n");
}

export const messageUrl = (text: string) => wa(text.slice(0, 3000));

export const externalChatAttributes = { target: "_blank", rel: "noopener noreferrer" } as const;
