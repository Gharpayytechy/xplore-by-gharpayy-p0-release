// Pure form models and request builders for the live commercial pages. Kept out of the
// component files so they stay testable and fast-refresh friendly.
import {
  type OfferLine,
  type PackageEntry,
  type Row,
  eligibleQuote,
  offerTotals,
  packageError,
  parsePaise,
  text,
  validDay,
} from "./commercial";

export type Basis = "Nightly" | "Package" | "Custom";
export interface AppliedRate {
  rateRuleId: string;
  from: string;
  to: string;
  kind: string;
  amountPaise: string;
  packageNights?: number;
  source: string;
}
export interface Pricing {
  rentPaise: string;
  appliedRates: AppliedRate[];
  depositPaise: string;
  maxDiscountPaise: string;
  nights: number;
}
export interface Editor {
  mode: "create" | "edit" | "revise";
  id?: string;
  enquiryId: string;
  propertyId: string;
  unitId: string;
  checkIn: string;
  checkOut: string;
  quantity: string;
  expiresAtIst: string;
  alias: string;
  propertyPublicId: string;
  propertyName: string;
  zone: string;
  roomLabel: string;
  guests: string;
  basis: Basis;
  customApproved: boolean;
  customReason: string;
  lines: OfferLine[];
  discountPaise: string;
  depositPaise: string;
  tokenPaise: string;
  terms: string;
  cancellationTerms: string;
  extensionTerms: string;
  paymentInstruction: string;
  appliedRates: AppliedRate[];
  pricing: Pricing | null;
}

export type Kind = "Base" | "Weekday" | "Weekend" | "Seasonal";
export const amountFields = [
  ["nightlyPaise", "Nightly amount (paise)"],
  ["depositPaise", "Deposit (paise)"],
  ["maintenancePaise", "Maintenance (paise)"],
  ["foodPaise", "Food (paise)"],
  ["feesPaise", "Approved fees (paise)"],
  ["maxDiscountPaise", "Maximum authorized discount (paise)"],
] as const;
export type AmountField = (typeof amountFields)[number][0];
export interface RateForm {
  unitId: string;
  kind: Kind;
  from: string;
  to: string;
  validUntil: string;
  source: string;
  amounts: Record<AmountField, string>;
  packages: PackageEntry[];
  replacesRateRuleId: string;
}

export interface Issuer {
  entity: string;
  gstin: string;
  address: string;
  verified: boolean;
}

export const fundings = ["Employer", "Allowance", "Employee"] as const;
export interface CohortForm {
  id?: string;
  name: string;
  employer: string;
  propertyId: string;
  quoteId: string;
  checkIn: string;
  checkOut: string;
  members: string;
  allowancePaise: string;
  funding: (typeof fundings)[number];
}

export interface SettingsForm {
  zones: string;
  open: string;
  close: string;
  routingPhone: string;
  entity: string;
  gstin: string;
  address: string;
  issuerVerified: boolean;
  paymentInstruction: string;
  paymentVerified: boolean;
}

/** Builds the request snapshot or returns a validation message. */
export function buildQuoteSnapshot(e: Editor) {
  const discount = parsePaise(e.discountPaise);
  const deposit = parsePaise(e.depositPaise);
  const token = parsePaise(e.tokenPaise);
  if (discount === null || deposit === null || token === null)
    return { error: "Discount, deposit and token must be whole paise." } as const;
  const guests = Number(e.guests);
  if (!Number.isInteger(guests) || guests < 1)
    return { error: "Guests must be a positive whole number." } as const;
  if (!e.appliedRates.length)
    return { error: "Load the approved pricing for this unit and stay first." } as const;
  if (!e.terms.trim()) return { error: "Write the applicable terms." } as const;
  if (e.basis === "Custom" && (!e.customApproved || !e.customReason.trim()))
    return { error: "Custom pricing needs explicit approval and a reason." } as const;
  if (e.lines.some((l) => !l.label.trim()))
    return { error: "Every charge line needs a description." } as const;
  const t = offerTotals(e.lines, discount, deposit, token);
  if ("error" in t) return { error: t.error } as const;
  const optional = (key: string, value: string) => (value.trim() ? { [key]: value.trim() } : {});
  return {
    snapshot: {
      alias: e.alias.trim(),
      propertyPublicId: e.propertyPublicId,
      propertyName: e.propertyName,
      zone: e.zone,
      roomLabel: e.roomLabel,
      guests,
      basis: e.basis,
      appliedRates: e.appliedRates,
      lines: e.lines.map((l) => ({ ...l, label: l.label.trim() })),
      discountPaise: discount.toString(),
      depositPaise: deposit.toString(),
      tokenPaise: token.toString(),
      netPaise: t.net.toString(),
      taxPaise: t.tax.toString(),
      chargesPaise: t.charges.toString(),
      totalPaise: t.total.toString(),
      balancePaise: t.balance.toString(),
      terms: e.terms.trim(),
      customApproved: e.customApproved,
      ...optional("customReason", e.customReason),
      ...optional("cancellationTerms", e.cancellationTerms),
      ...optional("extensionTerms", e.extensionTerms),
      ...optional("paymentInstruction", e.paymentInstruction),
    },
  } as const;
}

/**
 * Quotes that can extend a checked-in booking: eligible, distinct from the original, same
 * enquiry, unit and quantity, starting exactly at the current checkout, and not already
 * backing a reservation. Mirrors the server guard; the server remains authoritative.
 */
export function extensionCandidates(
  booking: Row,
  quotes: Row[],
  bookings: Row[],
  now = Date.now(),
) {
  const reserved = new Set(
    bookings.filter((b) => text(b["status"]) !== "Cancelled").map((b) => text(b["quoteId"])),
  );
  return quotes.filter(
    (q) =>
      eligibleQuote(q, now) &&
      q._id !== text(booking["quoteId"]) &&
      !reserved.has(q._id) &&
      text(q["enquiryId"]) === text(booking["enquiryId"]) &&
      text(q["unitId"]) === text(booking["unitId"]) &&
      Number(q["quantity"]) === Number(booking["quantity"]) &&
      text(q["checkIn"]) === text(booking["checkOut"]) &&
      text(q["checkOut"]) > text(q["checkIn"]),
  );
}

/** Issuer payload under the approved contract; verification needs GSTIN and address. */
export function issuerPayload(i: Issuer) {
  if (!i.entity.trim()) return { error: "Enter the issuing entity." } as const;
  if (i.verified && (!i.gstin.trim() || !i.address.trim()))
    return { error: "A verified issuer needs its GSTIN and address." } as const;
  return {
    issuer: {
      entity: i.entity.trim(),
      ...(i.gstin.trim() && { gstin: i.gstin.trim() }),
      ...(i.address.trim() && { address: i.address.trim() }),
      verified: i.verified,
    },
  } as const;
}

/** Reservations that match a quote: confirmed from it, or extended by it. */
export function matchingBookings(quote: Row | undefined, bookings: Row[]) {
  if (!quote) return [];
  return bookings.filter(
    (b) =>
      ["Confirmed", "Checked-in", "Checked-out"].includes(text(b["status"])) &&
      (text(b["quoteId"]) === quote._id ||
        (text(b["enquiryId"]) === text(quote["enquiryId"]) &&
          text(b["unitId"]) === text(quote["unitId"]) &&
          text(quote["checkIn"]) >= text(b["checkIn"]) &&
          text(quote["checkOut"]) <= text(b["checkOut"]))),
  );
}

/** Builds the approved rate-rule payload, or a validation message. */
export function ratePayload(f: RateForm) {
  if (!f.unitId) return { error: "Select a unit." } as const;
  if (![f.from, f.to, f.validUntil].every(validDay))
    return { error: "Enter valid dates." } as const;
  if (!(f.from < f.to && f.to <= f.validUntil))
    return { error: "Dates must satisfy from < to ≤ valid until." } as const;
  if (!f.source.trim()) return { error: "Record the rate source." } as const;
  const parsed: Record<string, string> = {};
  for (const [key, label] of amountFields) {
    const raw = f.amounts[key].trim();
    if (key === "nightlyPaise" && raw === "") continue;
    const value = parsePaise(raw);
    if (value === null) return { error: `${label} must be whole paise.` } as const;
    parsed[key] = value.toString();
  }
  const pkg = packageError(f.packages, f.kind);
  if (pkg) return { error: pkg } as const;
  if (parsed["nightlyPaise"] === undefined && !f.packages.length)
    return { error: "Enter a nightly amount or at least one package." } as const;
  return {
    payload: {
      unitId: f.unitId,
      kind: f.kind,
      from: f.from,
      to: f.to,
      validUntil: f.validUntil,
      source: f.source.trim(),
      ...parsed,
      packages: f.packages.map((p) => ({ nights: p.nights, amountPaise: p.amountPaise.trim() })),
      ...(f.replacesRateRuleId && { replacesRateRuleId: f.replacesRateRuleId }),
    },
  } as const;
}

/** Payload under the approved cohort contract: members is a positive head count. */
export function cohortPayload(f: CohortForm) {
  const members = Number(f.members);
  const allowance = parsePaise(f.allowancePaise);
  if (!f.name.trim() || !f.employer.trim())
    return { error: "Enter the cohort and employer names." } as const;
  if (!validDay(f.checkIn) || !validDay(f.checkOut) || f.checkIn >= f.checkOut)
    return { error: "Enter ordered check-in and check-out dates." } as const;
  if (!Number.isInteger(members) || members < 1)
    return { error: "Members must be a positive whole number." } as const;
  if (allowance === null) return { error: "Allowance must be whole paise." } as const;
  return {
    payload: {
      name: f.name.trim(),
      employer: f.employer.trim(),
      checkIn: f.checkIn,
      checkOut: f.checkOut,
      members,
      allowancePaise: allowance.toString(),
      funding: f.funding,
      ...(f.propertyId && { propertyId: f.propertyId }),
      ...(f.quoteId && { quoteId: f.quoteId }),
    },
  } as const;
}

/** Settings payload; finance values are sent only when entered so stored ones are kept. */
export function settingsPayload(f: SettingsForm) {
  const zones = f.zones
    .split(",")
    .map((z) => z.trim())
    .filter(Boolean);
  if (new Set(zones).size !== zones.length) return { error: "Zones must be distinct." } as const;
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!time.test(f.open) || !time.test(f.close) || f.open >= f.close)
    return { error: "Opening must be before closing (HH:mm)." } as const;
  if (f.routingPhone.trim() && !/^\+[1-9][0-9]{7,14}$/.test(f.routingPhone.trim()))
    return { error: "Routing phone must be in E.164 format, e.g. +919000000000." } as const;
  if (f.issuerVerified && (!f.entity.trim() || !f.gstin.trim() || !f.address.trim()))
    return { error: "A verified issuer needs entity, GSTIN and address." } as const;
  if ((f.gstin.trim() || f.address.trim()) && !f.entity.trim())
    return { error: "Enter the issuer entity." } as const;
  return {
    payload: {
      zones,
      hours: { open: f.open, close: f.close },
      ...(f.routingPhone.trim() && { routingPhone: f.routingPhone.trim() }),
      finance: {
        ...(f.entity.trim() && {
          issuer: {
            entity: f.entity.trim(),
            ...(f.gstin.trim() && { gstin: f.gstin.trim() }),
            ...(f.address.trim() && { address: f.address.trim() }),
            verified: f.issuerVerified,
          },
        }),
        ...(f.paymentInstruction.trim() && { paymentInstruction: f.paymentInstruction.trim() }),
        paymentVerified: f.paymentVerified,
      },
    },
  } as const;
}

export function reportQuery(kind: string, from: string, to: string, format: "json" | "csv") {
  const params = new URLSearchParams({ format, ...(from && { from }), ...(to && { to }) });
  return `/reports/${kind}?${params.toString()}`;
}
