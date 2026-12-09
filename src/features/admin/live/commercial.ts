// Shared helpers for the live commercial pages (quotes, bookings, invoices, payments,
// pricing, cohorts). Amounts are integer paise handled as bigint; the server remains the
// authority for every financial and inventory rule; previews here only mirror it.
import { useContext } from "react";
import { PermissionsContext } from "@/features/auth/api";

export type Row = Record<string, unknown> & { _id: string };

export const usePermissions = () => {
  const permissions = useContext(PermissionsContext);
  return (permission: string) => permissions.includes(permission);
};

export const text = (value: unknown) =>
  value === undefined || value === null ? "" : String(value);

/** Parses a non-negative whole-paise amount; returns null for anything else. */
export function parsePaise(value: string): bigint | null {
  const trimmed = value.trim();
  return /^\d{1,17}$/.test(trimmed) ? BigInt(trimmed) : null;
}

/** Converts a stored paise value (number, decimal string or bigint) to bigint. */
export function toPaise(value: unknown): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isSafeInteger(value)) return BigInt(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return BigInt(value);
  return 0n;
}

/** Exact INR display from paise without floating point. */
export function inr(value: unknown) {
  const paise = toPaise(value);
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const rupees = (abs / 100n).toString();
  const last3 = rupees.slice(-3);
  const rest = rupees.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  const grouped = rest ? `${rest},${last3}` : last3;
  return `${negative ? "-" : ""}₹${grouped}.${(abs % 100n).toString().padStart(2, "0")}`;
}

/** Today in the Asia/Kolkata business timezone. */
export function businessToday(now = Date.now()) {
  return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
}

export function addDays(day: string, count: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + count);
  return d.toISOString().slice(0, 10);
}

/** Nights in a checkout-exclusive stay; 0 for invalid input. */
export function nights(from: string, to: string) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : 0;
}

export const validDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

/** datetime-local value entered in IST → UTC ISO instant (or "" when invalid). */
export function istToUtc(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return "";
  const ms = Date.parse(`${value}:00+05:30`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : "";
}

/** UTC instant → datetime-local value in IST. */
export function utcToIst(value: unknown) {
  const ms = Date.parse(text(value));
  return Number.isFinite(ms) ? new Date(ms + 330 * 60_000).toISOString().slice(0, 16) : "";
}

export const istDisplay = (value: unknown) => {
  const local = utcToIst(value);
  return local ? `${local.replace("T", " ")} IST` : "—";
};

/** Quotes that may back a reservation, document or cohort. */
export function eligibleQuote(q: Record<string, unknown>, now = Date.now()) {
  return (
    ["Approved", "Shared"].includes(text(q["status"])) &&
    q["archived"] !== true &&
    Date.parse(text(q["expiresAt"])) > now
  );
}

/** Display status: approved offers past expiry read as Expired (computed, never stored). */
export function quoteStatus(q: Record<string, unknown>, now = Date.now()) {
  const status = text(q["status"]);
  return status !== "Superseded" && Date.parse(text(q["expiresAt"])) <= now ? "Expired" : status;
}

export interface OfferLine {
  lineId: string;
  label: string;
  quantity: number;
  unitPaise: string;
  taxBps: number;
  taxInclusive: boolean;
}

/**
 * Preview of the approved offer arithmetic (identical to the server's reconciliation):
 * proportional discount allocation, half-up tax, inclusive tax extraction,
 * charges = net + tax, total = charges + deposit, balance = total - token.
 */
export function offerTotals(lines: OfferLine[], discount: bigint, deposit: bigint, token: bigint) {
  if (!lines.length) return { error: "Add at least one charge line." } as const;
  const amounts: bigint[] = [];
  for (const line of lines) {
    const unit = parsePaise(line.unitPaise);
    if (unit === null || !Number.isInteger(line.quantity) || line.quantity < 1)
      return {
        error: `Line "${line.label || line.lineId}" needs a whole quantity and paise amount.`,
      } as const;
    if (!Number.isInteger(line.taxBps) || line.taxBps < 0 || line.taxBps > 10000)
      return { error: "Tax basis points must be between 0 and 10000." } as const;
    amounts.push(BigInt(line.quantity) * unit);
  }
  const gross = amounts.reduce((a, b) => a + b, 0n);
  if (discount > gross) return { error: "Discount cannot exceed the line charges." } as const;
  const ratio = (n: bigint, a: bigint, b: bigint) => (n * a + b / 2n) / b;
  let left = discount;
  let net = 0n;
  let tax = 0n;
  lines.forEach((line, i) => {
    const amount = amounts[i]!;
    const proportional = gross ? (discount * amount) / gross : 0n;
    const share = i === amounts.length - 1 ? left : left < proportional ? left : proportional;
    left -= share;
    const discounted = amount - share;
    const bps = BigInt(line.taxBps);
    const t = line.taxInclusive
      ? ratio(discounted, bps, 10000n + bps)
      : ratio(discounted, bps, 10000n);
    net += line.taxInclusive ? discounted - t : discounted;
    tax += t;
  });
  const charges = net + tax;
  const total = charges + deposit;
  if (token > total)
    return { error: "Booking token cannot exceed the total including deposit." } as const;
  return { net, tax, charges, total, balance: total - token } as const;
}

export type PaymentKind = "Collection" | "Refund" | "Credit";
export interface PaymentForm {
  invoiceId: string;
  kind: PaymentKind;
  businessDate: string;
  chargePaise: string;
  depositPaise: string;
  method: string;
  reference: string;
  reason: string;
  originalPaymentId: string;
  referenceKey: string;
}

/**
 * Builds the exact operation-specific payload the payments endpoint accepts, or an error.
 * Collections and refunds are cash movements (method + reference); credits are charge-only
 * with a reason; refunds name their same-invoice source collection.
 */
export function paymentPayload(f: PaymentForm, today = businessToday()) {
  const charge = parsePaise(f.chargePaise || "0");
  const deposit = parsePaise(f.depositPaise || "0");
  if (!f.invoiceId) return { error: "Select an issued invoice." } as const;
  if (!validDay(f.businessDate) || f.businessDate > today)
    return { error: "Business date must be a valid date on or before today (IST)." } as const;
  if (charge === null || deposit === null)
    return { error: "Amounts must be whole paise." } as const;
  if (charge + deposit <= 0n) return { error: "Enter a positive amount." } as const;
  if (f.kind === "Credit") {
    if (deposit !== 0n) return { error: "Credits apply to charges only." } as const;
    if (!f.reason.trim()) return { error: "A credit needs a reason." } as const;
    return {
      payload: {
        invoiceId: f.invoiceId,
        kind: f.kind,
        businessDate: f.businessDate,
        chargePaise: charge.toString(),
        depositPaise: "0",
        reason: f.reason.trim(),
      },
    } as const;
  }
  if (!f.method) return { error: "Select a payment method." } as const;
  if (!f.reference.trim()) return { error: "Enter the payment reference." } as const;
  if (f.kind === "Refund") {
    if (!f.originalPaymentId) return { error: "Select the original collection." } as const;
    if (!f.reason.trim()) return { error: "A refund needs a reason." } as const;
  }
  return {
    payload: {
      invoiceId: f.invoiceId,
      kind: f.kind,
      businessDate: f.businessDate,
      chargePaise: charge.toString(),
      depositPaise: deposit.toString(),
      method: f.method,
      reference: f.reference.trim(),
      referenceKey: f.referenceKey,
      ...(f.kind === "Refund" && {
        originalPaymentId: f.originalPaymentId,
        reason: f.reason.trim(),
      }),
      ...(f.kind === "Collection" && f.reason.trim() && { reason: f.reason.trim() }),
    },
  } as const;
}

/** A new idempotency key for a genuinely new ledger operation; retries reuse the same key. */
export const newReferenceKey = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const packageNights = [5, 7, 14, 21, 28] as const;
export interface PackageEntry {
  nights: number;
  amountPaise: string;
}

/** Validates structured package entries: approved durations, distinct, whole paise. */
export function packageError(entries: PackageEntry[], kind: string) {
  if (entries.length && kind !== "Base") return "Packages apply to Base rates only.";
  const seen = new Set<number>();
  for (const entry of entries) {
    if (!packageNights.some((n) => n === entry.nights))
      return "Package nights must be 5, 7, 14, 21 or 28.";
    if (seen.has(entry.nights)) return `Duplicate ${entry.nights}-night package.`;
    seen.add(entry.nights);
    if (parsePaise(entry.amountPaise) === null) return "Package amounts must be whole paise.";
  }
  return "";
}
