import { availabilityError } from "@/features/admin/domain/availability";
import type { Quote, Workspace } from "@/features/admin/domain/workspace-schema";
import { validateFinanceQuote } from "@/features/finance/domain/quote-validation";
import { nights, today, validDate } from "@/lib/stay-dates";

export function quoteMath(
  rate: number,
  count: number,
  quantity: number,
  deposit: number,
  maintenance: number,
  fees: number,
  discount: number,
) {
  const amounts = [rate, count, quantity, deposit, maintenance, fees, discount];
  if (
    amounts.some((x) => !Number.isFinite(x) || x < 0) ||
    !Number.isInteger(count) ||
    count < 5 ||
    count > 28 ||
    !Number.isInteger(quantity) ||
    quantity < 1
  )
    throw new Error("Use valid non-negative amounts and 5–28 whole nights.");
  const rent = Math.round(rate * count * quantity * 100) / 100;
  if (discount > rent + maintenance + fees)
    throw new Error("Discount cannot reduce refundable deposit or exceed stay charges.");
  const total = Math.round((rent + deposit + maintenance + fees - discount) * 100) / 100;
  return { rent, total };
}

export function quoteError(w: Workspace, q: Quote) {
  if (q.finance) return validateFinanceQuote(w, q);
  const e = w.enquiries.find((e) => e.id === q.enquiryId && !e.archived);
  if (!e || !["Qualified", "Quote", "Follow-up"].includes(e.stage))
    return "Qualify the enquiry before quoting.";
  const u = w.units.find((u) => u.id === q.unitId && !u.archived);
  if (!u || u.propertyId !== e.propertyId || u.roomType !== e.room)
    return "Choose a room matching the enquiry property and room type.";
  const rate = w.rates.find((r) => r.id === q.rateId && r.unitId === q.unitId);
  if (!rate || !rate.approved || rate.from > q.from || rate.to < q.to)
    return "An approved date-specific rate must cover all nights.";
  if (q.from !== e.from || q.to !== e.to) return "Quote dates must match the editable enquiry.";
  const err = availabilityError(w, q.unitId, q.from, q.to, q.quantity);
  if (err) return err;
  if (!q.cancellation.trim() || !q.extension.trim())
    return "Written cancellation and extension terms are required.";
  if (!validDate(q.expiry) || q.expiry < today())
    return "Choose a valid quote expiry, not in the past.";
  try {
    const m = quoteMath(
      rate.nightly,
      nights(q.from, q.to),
      q.quantity,
      q.deposit,
      q.maintenance,
      q.fees,
      q.discount,
    );
    if (m.rent !== q.rent || m.total !== q.total) return "Quote arithmetic mismatch.";
  } catch (e) {
    return String(e instanceof Error ? e.message : e);
  }
  return "";
}
