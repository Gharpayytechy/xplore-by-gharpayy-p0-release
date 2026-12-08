import { availabilityError } from "@/features/admin/domain/availability";
import { blankEnquiry } from "@/features/admin/domain/enquiry";
import type { Quote, Workspace } from "@/features/admin/domain/workspace-schema";
import {
  emptyFinance,
  type Finance,
  type Pricing,
  pricingSchema,
  type Snapshot,
} from "@/features/finance/domain/finance-schema";
import { money, totals } from "@/features/finance/domain/money";
import { blankPricing, priceStay } from "@/features/finance/domain/pricing";
import {
  type QuoteInput,
  quoteStatus,
  validateFinanceQuote,
} from "@/features/finance/domain/quote-validation";
import { id } from "@/lib/record-id";
import { addNights, today, validDate } from "@/lib/stay-dates";
import { applyLedgerAction, type LedgerAction } from "./ledger";
import { assertSyntheticText, trainingDocumentNumber } from "./training-documents";

export type FinanceAction =
  | { type: "pricing"; values: Pricing[]; replace: boolean }
  | { type: "financeQuote"; value: QuoteInput }
  | { type: "shareQuote"; id: string }
  | LedgerAction
  | { type: "financeConfig"; value: Finance["config"] };

export function isFinanceAction(action: { type: string }): action is FinanceAction {
  return [
    "pricing",
    "financeQuote",
    "shareQuote",
    "invoiceCreate",
    "invoiceEdit",
    "invoiceIssue",
    "invoiceVoid",
    "payment",
    "credit",
    "financeConfig",
  ].includes(action.type);
}

export function applyFinance(w: Workspace, a: FinanceAction): string {
  const f = w.finance;
  switch (a.type) {
    case "pricing": {
      if (!a.values.length) throw new Error("Select units for pricing.");
      for (const raw of a.values) {
        const r = pricingSchema.parse(raw);
        if (
          !w.units.some((u) => u.id === r.unitId && !u.archived) ||
          !validDate(r.from) ||
          !validDate(r.to) ||
          r.to <= r.from ||
          !validDate(r.validUntil) ||
          !r.source.trim()
        )
          throw new Error("Pricing needs active inventory, valid dates, validity and source.");
        assertSyntheticText(r.source);
        if (Object.keys(r.packages).some((k) => !["5", "7", "14", "21", "28"].includes(k)))
          throw new Error("Packages support 5/7/14/21/28 nights only.");
        if (r.kind !== "Base" && Object.keys(r.packages).length)
          throw new Error("Packages belong to the base rule.");
        if (f.pricing.some((x) => x.id === r.id))
          throw new Error("Pricing history is immutable. Save a new revision.");
        const conflicts = f.pricing.filter(
          (x) =>
            x.unitId === r.unitId &&
            x.kind === r.kind &&
            !x.archived &&
            x.from < r.to &&
            x.to > r.from,
        );
        if (conflicts.length && !a.replace)
          throw new Error("Overlapping pricing rule. Confirm replacement in the preview.");
        for (const c of conflicts) c.archived = true;
        f.pricing.push(r);
      }
      return a.values.map((r) => r.unitId).join(",");
    }
    case "financeQuote": {
      const input = a.value;
      assertSyntheticText(
        [input.alias, input.terms, input.customReason, ...input.lines.map((l) => l.label)].join(
          "\n",
        ),
      );
      const to = addNights(input.from, input.count);
      const availability = availabilityError(w, input.unitId, input.from, to, input.quantity);
      if (availability) throw new Error(availability);
      const unit = w.units.find((u) => u.id === input.unitId);
      const property = w.properties.find((p) => p.id === unit?.propertyId);
      if (!unit || !property) throw new Error("Select a property and room.");
      let e = w.enquiries.find((e) => e.id === input.enquiryId && !e.archived);
      if (!e) {
        if (!input.alias.trim()) throw new Error("Enter a synthetic customer alias.");
        e = {
          ...blankEnquiry(),
          alias: input.alias,
          propertyId: property.id,
          area: property.locality,
          room: unit.roomType,
          from: input.from,
          to,
          guests: input.guests,
          consent: "Recorded",
          stage: "Qualified",
          channel: "Inventory quick quote",
        };
        w.enquiries.push(e);
      } else if (
        e.propertyId !== property.id ||
        e.room !== unit.roomType ||
        e.from !== input.from ||
        e.to !== to
      )
        throw new Error(
          "Linked enquiry property, room and dates must match. Edit the enquiry first.",
        );
      const priced = priceStay(
        w.finance.pricing,
        unit.id,
        input.from,
        to,
        input.quantity,
        input.basis,
        input.custom,
      );
      if (input.discount > priced.maxDiscount)
        throw new Error("Discount exceeds approved pricing limit.");
      const rentLine = input.lines[0];
      if (!rentLine || rentLine.unitPaise * rentLine.quantity !== priced.rent)
        throw new Error("Rent must match the approved pricing basis.");
      const t = totals(input.lines, input.discount, input.deposit, input.token);
      let previous: Quote | undefined;
      if (input.previousId) {
        previous = w.quotes.find((q) => q.id === input.previousId && q.enquiryId === e?.id);
        if (!previous) throw new Error("Previous quote version not found.");
        if (w.bookings.some((b) => b.quoteId === previous?.id && b.status !== "Cancelled"))
          throw new Error(
            "A reserved quote cannot be superseded. Create an explicit amendment separately.",
          );
      }
      const version =
        1 + Math.max(0, ...w.quotes.filter((q) => q.enquiryId === e?.id).map((q) => q.version));
      const snapshot: Snapshot = {
        number: previous?.finance?.number ?? trainingDocumentNumber("Q", f.nextQuote++),
        status: "Draft",
        alias: e.alias,
        propertyId: property.id,
        propertyName: property.name,
        zone: property.zone,
        room: unit.roomType,
        guests: input.guests,
        basis: input.basis,
        pricing: priced.pricing,
        lines: structuredClone(input.lines),
        discount: input.discount,
        deposit: input.deposit,
        token: input.token,
        expiryIST: input.expiryIST,
        terms: input.terms,
        customReason: input.customReason,
        customApproved: input.customApproved,
        paymentInstruction: f.config.paymentVerified ? f.config.paymentInstruction : "",
        net: t.net,
        tax: t.tax,
        charges: t.charges,
        total: t.total,
        balance: t.balance,
      };
      const q: Quote = {
        id: id("quote"),
        archived: false,
        enquiryId: e.id,
        unitId: unit.id,
        rateId: priced.pricing[0]?.id ?? "",
        from: input.from,
        to,
        quantity: input.quantity,
        rent: priced.rent / 100,
        deposit: input.deposit / 100,
        maintenance: 0,
        fees: 0,
        discount: input.discount / 100,
        total: t.total / 100,
        expiry: input.expiryIST.slice(0, 10),
        cancellation: input.terms,
        extension: input.terms,
        version,
        approved: false,
        created: today(),
        finance: snapshot,
      };
      const error = validateFinanceQuote(w, q);
      if (error) throw new Error(error);
      if (previous?.finance) {
        previous.finance.status = "Superseded";
        previous.approved = false;
      }
      w.quotes.push(q);
      e.stage = "Quote";
      return q.id;
    }
    case "shareQuote": {
      const q = w.quotes.find((q) => q.id === a.id);
      if (!q?.finance || !q.approved || quoteStatus(q) !== "Approved")
        throw new Error("Only an approved, unexpired quote can be manually marked shared.");
      q.finance.status = "Shared";
      return q.id;
    }
    case "invoiceCreate":
    case "invoiceEdit":
    case "invoiceIssue":
    case "invoiceVoid":
    case "payment":
    case "credit":
      return applyLedgerAction(w, a);
    case "financeConfig": {
      assertSyntheticText(
        a.value.entity + "\n" + a.value.address + "\n" + a.value.paymentInstruction,
      );
      if (a.value.verified && !a.value.entity.trim())
        throw new Error("Supply a synthetic legal entity before verification.");
      if (a.value.gstin && !a.value.verified)
        throw new Error("Tax identity requires explicit staff verification (training only).");
      if (a.value.paymentVerified && !a.value.paymentInstruction.trim())
        throw new Error("Enter explicit verified training payment instructions.");
      f.config = { ...a.value };
      return "finance-config";
    }
  }
}

export function migrateFinance(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const v = raw as Record<string, unknown>;
  if (v["version"] !== 1) return raw;
  if (v["finance"]) return raw;
  const f = emptyFinance();
  const rates = Array.isArray(v["rates"]) ? v["rates"] : [];
  for (const rawRate of rates) {
    const r = rawRate as Record<string, unknown>;
    if (typeof r["nightly"] !== "number" || typeof r["unitId"] !== "string") continue;
    f.pricing.push({
      ...blankPricing(r["unitId"]),
      id: String(r["id"]),
      from: String(r["from"]),
      to: String(r["to"]),
      nightly: money(r["nightly"].toFixed(2)),
      approved: r["approved"] === true,
      source: String(r["source"]),
      validUntil: String(r["to"]),
    });
  }
  return { ...v, finance: f };
}
