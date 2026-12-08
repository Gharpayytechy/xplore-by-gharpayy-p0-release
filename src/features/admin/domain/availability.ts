import type { Workspace } from "@/features/admin/domain/workspace-schema";
import { dateError, days, today } from "@/lib/stay-dates";

export function durationError(from: string, to: string) {
  return dateError(from, to, 5, today());
}

export function reserved(w: Workspace, unitId: string, date: string, exclude = "") {
  return w.bookings
    .filter(
      (b) =>
        b.id !== exclude &&
        b.unitId === unitId &&
        !b.archived &&
        b.status !== "Cancelled" &&
        b.from <= date &&
        b.to > date,
    )
    .reduce((s, b) => s + b.quantity, 0);
}

export function availabilityError(
  w: Workspace,
  unitId: string,
  from: string,
  to: string,
  quantity: number,
  exclude = "",
) {
  const error = durationError(from, to);
  if (error) return error;
  const unit = w.units.find((u) => u.id === unitId && !u.archived);
  if (!unit) return "Select an active room or bed.";
  if (!w.properties.some((p) => p.id === unit.propertyId && !p.archived))
    return "The property is archived or missing.";
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > unit.capacity)
    return "Quantity must fit the room/bed capacity.";
  for (const date of days(from, to)) {
    const cell = w.cells.find((c) => c.unitId === unitId && c.date === date);
    if (!cell || cell.state === "Unknown") return `Inventory unknown on ${date}. Confirm it first.`;
    if (cell.state === "Blocked") return `Blackout on ${date}: ${cell.reason || "Blocked"}`;
    if (cell.quantity - reserved(w, unitId, date, exclude) < quantity)
      return `Inventory conflict on ${date}.`;
  }
  return "";
}
