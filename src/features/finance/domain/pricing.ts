import { addNights, nights } from "@/features/explore/domain/inventory";
import { days, durationError, id, today, type Workspace } from "@/features/admin/domain/model";
import type { Snapshot } from "./finance-schema";
import type { Pricing } from "./finance-schema";
import { safe } from "./money";

export function expiryMs(ist: string) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(ist) ? Date.parse(`${ist}:00+05:30`) : NaN;
}

export const blankPricing = (unitId: string): Pricing => ({
  id: id("pricing"),
  unitId,
  from: today(),
  to: addNights(today(), 28),
  kind: "Base",
  nightly: null,
  packages: {},
  deposit: 0,
  maintenance: 0,
  food: 0,
  fees: 0,
  maxDiscount: 0,
  source: "",
  approved: false,
  validUntil: addNights(today(), 28),
  archived: false,
  created: new Date().toISOString(),
});

const priority = { Base: 0, Weekday: 1, Weekend: 2, Seasonal: 3 };

export function applicable(r: Pricing, date: string) {
  const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
  return (
    r.from <= date &&
    r.to > date &&
    (r.kind === "Base" || r.kind === "Seasonal" || r.kind === (weekend ? "Weekend" : "Weekday"))
  );
}

export function rateAt(w: Workspace, unitId: string, date: string, approvedOnly = true) {
  return w.finance.pricing
    .filter(
      (r) =>
        r.unitId === unitId &&
        !r.archived &&
        (!approvedOnly || r.approved) &&
        r.validUntil >= today() &&
        applicable(r, date),
    )
    .sort((a, b) => priority[b.kind] - priority[a.kind])[0];
}

export function priceStay(
  w: Workspace,
  unitId: string,
  from: string,
  to: string,
  quantity: number,
  basis: Snapshot["basis"],
  custom: number | null = null,
) {
  const err = durationError(from, to);
  if (err) throw new Error(err);
  if (!Number.isInteger(quantity) || quantity < 1)
    throw new Error("Quantity must be a positive whole number.");
  const used: Pricing[] = [];
  let rent = 0;
  const count = nights(from, to);
  if (basis === "Package") {
    const base = w.finance.pricing.find(
      (r) =>
        r.unitId === unitId &&
        !r.archived &&
        r.approved &&
        r.kind === "Base" &&
        r.from <= from &&
        r.to >= to &&
        r.validUntil >= today() &&
        r.packages[String(count)] !== undefined,
    );
    if (!base) throw new Error("No approved package covers the complete stay.");
    used.push(base);
    rent = (base.packages[String(count)] ?? 0) * quantity;
  } else {
    for (const date of days(from, to)) {
      const r = rateAt(w, unitId, date);
      if (!r || r.nightly === null) throw new Error(`Approved rate unknown on ${date}.`);
      if (!used.some((x) => x.id === r.id)) used.push(r);
      rent += r.nightly * quantity;
    }
    if (basis === "Custom") {
      if (custom === null) throw new Error("Enter an explicitly approved custom stay price.");
      rent = custom * quantity;
    }
  }
  const base =
    w.finance.pricing.find(
      (r) =>
        r.unitId === unitId &&
        !r.archived &&
        r.approved &&
        r.kind === "Base" &&
        r.from <= from &&
        r.to >= to &&
        r.validUntil >= today(),
    ) ?? used[0];
  if (!base) throw new Error("Pricing coverage unknown.");
  return {
    rent: safe(rent),
    pricing: structuredClone(used),
    deposit: base.deposit * quantity,
    maintenance: base.maintenance * quantity,
    food: base.food * quantity,
    fees: base.fees * quantity,
    maxDiscount: base.maxDiscount * quantity,
  };
}
