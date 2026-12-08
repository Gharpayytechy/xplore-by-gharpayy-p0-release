import { canonicalListingUrl, cleanPropertyLink } from "@/config/public-handoffs";
import { durationError } from "@/features/admin/domain/availability";
import type { Enquiry, Workspace } from "@/features/admin/domain/workspace-schema";
import { id } from "@/lib/record-id";
import { addNights, today } from "@/lib/stay-dates";

export function enquiryError(w: Workspace, e: Enquiry) {
  if (!e.alias.trim()) return "Use a synthetic enquiry alias, not personal details.";
  if (!Number.isInteger(e.guests) || e.guests < 1) return "Enter a positive whole guest count.";
  if (e.budget !== null && (!Number.isFinite(e.budget) || e.budget < 0))
    return "Enter a valid total budget.";
  if (e.stage !== "New" && e.stage !== "Lost") {
    const err = durationError(e.from, e.to);
    if (err) return err;
    const p = w.properties.find((p) => p.id === e.propertyId && !p.archived);
    if (!p || !p.rooms.includes(e.room)) return "Select an active property and its room type.";
    if (e.consent !== "Recorded") return "Record consent before qualification.";
  }
  return "";
}

export function duplicateEnquiry(w: Workspace, e: Enquiry) {
  return w.enquiries.find(
    (x) =>
      x.id !== e.id &&
      !x.archived &&
      x.alias.trim().toLowerCase() === e.alias.trim().toLowerCase() &&
      x.propertyId === e.propertyId &&
      x.from === e.from &&
      x.to === e.to,
  );
}

export function parseDailyBudget(
  text: string,
): Pick<Enquiry, "budgetBand" | "budgetBasis" | "dailyBudget"> {
  const t = text.trim();
  if (!t) return { budgetBand: "", budgetBasis: "", dailyBudget: null };
  const basis = /whole group/i.test(t) ? "group" : /room|bed/i.test(t) ? "per-unit" : "";
  if (/flexible \/ not sure/i.test(t))
    return { budgetBand: "flexible", budgetBasis: "", dailyBudget: null };
  const nums = [...t.matchAll(/₹?([\d,]+)/g)]
    .map((m) => Number((m[1] ?? "").replace(/,/g, "")))
    .filter((n) => n > 0);
  const known: Record<string, string> = {
    "under 600": "below-600",
    "600-800": "600-800",
    "800-1000": "800-1000",
    "1000-1200": "1000-1200",
    "1200+": "above-1200",
  };
  const key = /under/i.test(t)
    ? `under ${nums[0]}`
    : /\+/.test(t)
      ? `${nums[0]}+`
      : nums.length >= 2
        ? `${nums[0]}-${nums[1]}`
        : "";
  if (known[key]) return { budgetBand: known[key], budgetBasis: basis, dailyBudget: null };
  if (nums.length === 1)
    return { budgetBand: "custom", budgetBasis: basis, dailyBudget: nums[0] ?? null };
  return { budgetBand: "", budgetBasis: "", dailyBudget: null };
}

export function parseEnquiry(text: string, w: Workspace): Partial<Enquiry> {
  const f: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const match = line.match(/^([\w -]+):\s*(.+)$/);
    if (match?.[1] && match[2]) f[match[1].trim().toLowerCase()] = match[2].trim();
  }
  const property = w.properties.find((p) => p.name.toLowerCase() === f["property"]?.toLowerCase());
  const from = f["check-in"] ?? "";
  const count = Number(f["duration"]?.match(/\d+/)?.[0]);
  return {
    propertyId: property?.id ?? "",
    area: f["area"] ?? property?.locality ?? "",
    room: f["room type"] ?? "",
    from,
    to: f["check-out"] ?? (Number.isInteger(count) ? addNights(from, count) : ""),
    guests: Math.max(1, Number(f["guests"]) || 1),
    budget: f["budget"] ? Number(f["budget"].replace(/[^\d.]/g, "")) || null : null,
    purpose: f["purpose"] ?? "",
    ...parseDailyBudget(f["daily budget"] ?? ""),
    accommodation: f["room preference"] ?? "",
    segment: f["segment"] ?? "",
    stayCategory: f["stay category"] ?? "",
    amenityMust: f["must-have amenities"] ?? "",
    amenityNice: f["nice-to-have amenities"] ?? "",
    depositPreference: f["deposit preference"] ?? "",
    homePreferences: [
      ["Meals", f["meals"]],
      ["Kitchen", f["kitchen"]],
      ["Laundry", f["laundry"]],
    ]
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}: ${v}`)
      .join("; "),
    propertyLink: property?.catalogueId
      ? canonicalListingUrl(property.catalogueId)
      : cleanPropertyLink(f["property link"] ?? ""),
  };
}

export function blankEnquiry(): Enquiry {
  return {
    id: id("enquiry"),
    archived: false,
    alias: "",
    propertyId: "",
    area: "",
    room: "",
    from: "",
    to: "",
    guests: 1,
    budget: null,
    budgetBand: "",
    budgetBasis: "",
    dailyBudget: null,
    accommodation: "",
    segment: "",
    stayCategory: "",
    amenityMust: "",
    amenityNice: "",
    depositPreference: "",
    homePreferences: "",
    purpose: "",
    channel: "WhatsApp manual",
    owner: "Operator A",
    stage: "New",
    consent: "Unknown",
    created: today(),
    reason: "",
    propertyLink: "",
  };
}
