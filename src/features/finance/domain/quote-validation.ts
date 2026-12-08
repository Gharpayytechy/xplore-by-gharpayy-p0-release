import { availabilityError } from "@/features/admin/domain/availability";
import type { Quote, Workspace } from "@/features/admin/domain/workspace-schema";
import type { Line, Snapshot } from "@/features/finance/domain/finance-schema";
import { totals } from "@/features/finance/domain/money";
import { expiryMs } from "@/features/finance/domain/pricing";
import { days } from "@/lib/stay-dates";

export function quoteStatus(q: Quote, now = Date.now()) {
  if (!q.finance) return q.approved ? "Approved" : "Draft";
  if (q.finance.status === "Superseded") return "Superseded";
  if (expiryMs(q.finance.expiryIST) <= now) return "Expired";
  return q.finance.status;
}

export interface QuoteInput {
  enquiryId: string;
  unitId: string;
  from: string;
  count: number;
  guests: number;
  quantity: number;
  alias: string;
  basis: Snapshot["basis"];
  custom: number | null;
  customReason: string;
  customApproved: boolean;
  lines: Line[];
  discount: number;
  deposit: number;
  token: number;
  expiryIST: string;
  terms: string;
  previousId: string;
}

export function validateFinanceQuote(w: Workspace, q: Quote) {
  const f = q.finance;
  if (!f) return "Finance snapshot missing.";
  if (["Superseded", "Expired"].includes(quoteStatus(q))) return "Quote is expired or superseded.";
  const e = w.enquiries.find((e) => e.id === q.enquiryId && !e.archived);
  if (!e || !["Qualified", "Quote", "Follow-up"].includes(e.stage))
    return "Qualify the enquiry before quoting.";
  if (e.from !== q.from || e.to !== q.to) return "Quote dates must match the editable enquiry.";
  const unit = w.units.find((u) => u.id === q.unitId && !u.archived);
  if (!unit || unit.propertyId !== e.propertyId || unit.roomType !== e.room)
    return "Choose a matching property and room.";
  const availability = availabilityError(w, q.unitId, q.from, q.to, q.quantity);
  if (availability) return availability;
  if (!f.terms.trim())
    return "Write explicit applicable terms, or state that terms remain unknown.";
  if (!Number.isFinite(expiryMs(f.expiryIST)) || expiryMs(f.expiryIST) <= Date.now())
    return "Choose a future expiry date and time IST.";
  if (f.basis === "Custom" && (!f.customApproved || !f.customReason.trim()))
    return "Custom pricing requires explicit local approval and reason.";
  for (const date of days(q.from, q.to)) {
    if (!f.pricing.some((r) => r.approved && r.from <= date && r.to > date))
      return `Approved snapshot coverage missing on ${date}.`;
  }
  try {
    const t = totals(f.lines, f.discount, f.deposit, f.token);
    if (
      ["net", "tax", "charges", "total", "balance"].some(
        (k) => t[k as keyof typeof t] !== f[k as keyof Snapshot],
      ) ||
      q.total !== f.total / 100 ||
      q.deposit !== f.deposit / 100
    )
      return "Quote arithmetic mismatch.";
  } catch (e) {
    return e instanceof Error ? e.message : "Invalid amounts.";
  }
  return "";
}
