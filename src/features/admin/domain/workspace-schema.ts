import {
  emptyFinance,
  financeSchema,
  snapshotSchema,
} from "@/features/finance/domain/finance-schema";
import { id } from "@/lib/record-id";
import { z } from "zod";

export const stages = [
  "New",
  "Qualified",
  "Quote",
  "Follow-up",
  "Confirmed",
  "Checked-in",
  "Checked-out",
  "Lost",
] as const;

export type Stage = (typeof stages)[number];

const base = z.object({ id: z.string(), archived: z.boolean().default(false) });

export const propertySchema = base.extend({
  name: z.string(),
  zone: z.string(),
  locality: z.string(),
  landmark: z.string(),
  rooms: z.array(z.string()),
  amenities: z.string(),
  rules: z.string(),
  policy: z.string(),
  pgTier: z.string(),
  pgMin: z.number().nullable(),
  pgMax: z.number().nullable(),
  depositTerms: z.string(),
  cancellation: z.string(),
  sourceUrl: z.string(),
  catalogueId: z.string(),
  state: z.enum(["Draft", "Review", "Published"]),
  provenance: z.record(
    z.string(),
    z.object({ source: z.string(), checked: z.string(), note: z.string() }),
  ),
  photos: z.array(
    z.object({ id: z.string(), data: z.string(), alt: z.string(), source: z.string() }),
  ),
});

export type Property = z.infer<typeof propertySchema>;

const unitSchema = base.extend({
  propertyId: z.string(),
  name: z.string(),
  roomType: z.string(),
  kind: z.enum(["Room", "Bed"]),
  capacity: z.number(),
});

export type Unit = z.infer<typeof unitSchema>;

const cellSchema = z.object({
  id: z.string(),
  unitId: z.string(),
  date: z.string(),
  state: z.enum(["Confirmed", "Unknown", "Blocked"]),
  quantity: z.number(),
  reason: z.string(),
});

export type Cell = z.infer<typeof cellSchema>;

const enquirySchema = base.extend({
  alias: z.string(),
  propertyId: z.string(),
  area: z.string(),
  room: z.string(),
  from: z.string(),
  to: z.string(),
  guests: z.number(),
  budget: z.number().nullable(),
  budgetBand: z.string().default(""),
  budgetBasis: z.string().default(""),
  dailyBudget: z.number().nullable().default(null),
  accommodation: z.string().default(""),
  segment: z.string().default(""),
  stayCategory: z.string().default(""),
  amenityMust: z.string().default(""),
  amenityNice: z.string().default(""),
  depositPreference: z.string().default(""),
  homePreferences: z.string().default(""),
  purpose: z.string(),
  channel: z.string(),
  owner: z.string(),
  stage: z.enum(stages),
  consent: z.enum(["Unknown", "Recorded", "Declined"]),
  created: z.string(),
  reason: z.string(),
  propertyLink: z.string(),
});

export type Enquiry = z.infer<typeof enquirySchema>;

const rateSchema = z.object({
  id: z.string(),
  unitId: z.string(),
  from: z.string(),
  to: z.string(),
  nightly: z.number(),
  approved: z.boolean(),
  source: z.string(),
});

export type Rate = z.infer<typeof rateSchema>;

const quoteSchema = base.extend({
  enquiryId: z.string(),
  unitId: z.string(),
  rateId: z.string(),
  from: z.string(),
  to: z.string(),
  quantity: z.number(),
  rent: z.number(),
  deposit: z.number(),
  maintenance: z.number(),
  fees: z.number(),
  discount: z.number(),
  total: z.number(),
  expiry: z.string(),
  cancellation: z.string(),
  extension: z.string(),
  version: z.number(),
  approved: z.boolean(),
  created: z.string(),
  finance: snapshotSchema.optional(),
});

export type Quote = z.infer<typeof quoteSchema>;

const bookingSchema = base.extend({
  enquiryId: z.string(),
  quoteId: z.string(),
  unitId: z.string(),
  from: z.string(),
  to: z.string(),
  quantity: z.number(),
  status: z.enum(["Confirmed", "Checked-in", "Checked-out", "Cancelled"]),
  reason: z.string(),
  created: z.string(),
});

export type Booking = z.infer<typeof bookingSchema>;

const taskSchema = base.extend({
  title: z.string(),
  enquiryId: z.string(),
  owner: z.string(),
  due: z.string(),
  priority: z.enum(["High", "Normal", "Low"]),
  status: z.enum(["Open", "Done"]),
  reason: z.string(),
});

export type Task = z.infer<typeof taskSchema>;

const ownerSchema = base.extend({
  alias: z.string(),
  propertyId: z.string(),
  contact: z.string(),
  agreement: z.boolean(),
  identity: z.boolean(),
  photos: z.boolean(),
  terms: z.boolean(),
  status: z.enum(["New", "Review", "Ready"]),
});

export type Owner = z.infer<typeof ownerSchema>;

const cohortSchema = base.extend({
  name: z.string(),
  employer: z.string(),
  propertyId: z.string(),
  from: z.string(),
  to: z.string(),
  members: z.number(),
  allowance: z.number(),
  funding: z.enum(["Employer", "Allowance", "Employee"]),
  approval: z.enum(["Requested", "Approved", "Declined"]),
  quoteId: z.string(),
});

export type Cohort = z.infer<typeof cohortSchema>;

const settingsSchema = z.object({
  zones: z.array(z.string()),
  team: z.array(z.string()),
  open: z.string(),
  close: z.string(),
  routing: z.string(),
  roles: z.record(z.string(), z.array(z.string())),
});

export type Settings = z.infer<typeof settingsSchema>;

export const workspaceSchema = z.object({
  version: z.literal(1),
  finance: financeSchema.default(emptyFinance),
  properties: z.array(propertySchema),
  units: z.array(unitSchema),
  cells: z.array(cellSchema),
  enquiries: z.array(enquirySchema),
  rates: z.array(rateSchema),
  quotes: z.array(quoteSchema),
  bookings: z.array(bookingSchema),
  tasks: z.array(taskSchema),
  owners: z.array(ownerSchema),
  cohorts: z.array(cohortSchema),
  settings: settingsSchema,
  audit: z.array(
    z.object({
      id: z.string(),
      at: z.string(),
      actor: z.string(),
      action: z.string(),
      entity: z.string(),
    }),
  ),
});

export type Workspace = z.infer<typeof workspaceSchema>;

export const emptyWorkspace = (): Workspace => ({
  version: 1,
  finance: emptyFinance(),
  properties: [],
  units: [],
  cells: [],
  enquiries: [],
  rates: [],
  quotes: [],
  bookings: [],
  tasks: [],
  owners: [],
  cohorts: [],
  settings: {
    zones: ["East", "Central", "North"],
    team: ["Operator A", "Operator B"],
    open: "09:00",
    close: "18:00",
    routing: "918307396042",
    roles: {
      Operator: ["Read", "Capture enquiry", "Manage tasks"],
      Manager: ["Read", "Edit inventory", "Approve quote", "Confirm booking"],
      Reviewer: ["Read", "Review provenance"],
    },
  },
  audit: [],
});

export const blankProperty = (): Property => ({
  id: id("property"),
  archived: false,
  name: "",
  zone: "East",
  locality: "",
  landmark: "",
  rooms: ["Private"],
  amenities: "",
  rules: "",
  policy: "",
  pgTier: "",
  pgMin: null,
  pgMax: null,
  depositTerms: "",
  cancellation: "",
  sourceUrl: "",
  catalogueId: "",
  state: "Draft",
  provenance: {},
  photos: [],
});

export function completeness(p: Property) {
  const fields = [
    "name",
    "locality",
    "rooms",
    "amenities",
    "rules",
    "policy",
    "depositTerms",
    "cancellation",
    "landmark",
    "pgTier",
  ] as const;
  const filled = fields.filter((f) =>
    Array.isArray(p[f]) ? p[f].length > 0 : Boolean(p[f].trim()),
  );
  return {
    filled: filled.length,
    total: fields.length,
    percent: Math.round((filled.length / fields.length) * 100),
  };
}

export function propertyError(p: Property) {
  if (!p.name.trim() || !p.locality.trim() || !p.zone.trim())
    return "Name, locality and zone are required.";
  if (!p.rooms.length) return "Add at least one room type.";
  if (p.pgMin !== null && (!Number.isFinite(p.pgMin) || p.pgMin < 0)) return "Invalid PG minimum.";
  if (p.pgMax !== null && (!Number.isFinite(p.pgMax) || p.pgMax < 0)) return "Invalid PG maximum.";
  if (p.pgMin !== null && p.pgMax !== null && p.pgMin > p.pgMax)
    return "PG minimum cannot exceed maximum.";
  if (
    p.photos.some(
      (photo) =>
        !photo.alt.trim() ||
        !photo.source.trim() ||
        !/^data:image\/(png|jpeg|webp);base64,/.test(photo.data),
    )
  )
    return "Use your own PNG/JPEG/WebP with alt text and source.";
  return "";
}
