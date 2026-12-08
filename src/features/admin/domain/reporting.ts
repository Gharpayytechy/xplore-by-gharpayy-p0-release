import {
  completeness,
  stages,
  type Stage,
  type Workspace,
} from "@/features/admin/domain/workspace-schema";
import { today } from "@/lib/stay-dates";
import { addDays, format, parseISO } from "date-fns";

export interface Filters {
  from: string;
  to: string;
  zone: string;
  property: string;
  channel: string;
  query: string;
}

export const emptyFilters: Filters = {
  from: "",
  to: "",
  zone: "",
  property: "",
  channel: "",
  query: "",
};

export function matchingEnquiries(w: Workspace, f: Filters) {
  return w.enquiries.filter(
    (e) =>
      !e.archived &&
      (!f.from || e.created >= f.from) &&
      (!f.to || e.created <= f.to) &&
      (!f.property || e.propertyId === f.property) &&
      (!f.channel || e.channel === f.channel) &&
      (!f.zone || w.properties.some((p) => p.id === e.propertyId && p.zone === f.zone)) &&
      (!f.query ||
        JSON.stringify([e.alias, e.area, e.owner, e.purpose])
          .toLowerCase()
          .includes(f.query.toLowerCase())),
  );
}

export function metrics(w: Workspace, f: Filters) {
  const es = matchingEnquiries(w, f);
  const ps = w.properties.filter(
    (p) => !p.archived && (!f.zone || p.zone === f.zone) && (!f.property || p.id === f.property),
  );
  const ids = new Set(es.map((e) => e.id));
  const bookings = w.bookings.filter((b) => ids.has(b.enquiryId) && !b.archived);
  const active = bookings.filter((b) => b.status !== "Cancelled");
  const stageCounts = stages.map((stage: Stage) => ({
    stage,
    count: es.filter((e) => e.stage === stage).length,
    denominator: es.length,
  }));
  const channels = Array.from(new Set(es.map((e) => e.channel))).map((channel) => ({
    channel,
    count: es.filter((e) => e.channel === channel).length,
    confirmed: es.filter(
      (e) => e.channel === channel && ["Confirmed", "Checked-in", "Checked-out"].includes(e.stage),
    ).length,
  }));
  const scopeUnits = w.units.filter((u) => !u.archived && ps.some((p) => p.id === u.propertyId));
  const date = today();
  const cells = scopeUnits.map((u) => w.cells.find((c) => c.unitId === u.id && c.date === date));
  return {
    total: es.length,
    confirmed: active.length,
    conversion: es.length ? Math.round((active.length / es.length) * 100) : null,
    stageCounts,
    channels,
    properties: ps.length,
    complete: ps.filter((p) => completeness(p).percent === 100).length,
    known: cells.filter((c) => c && c.state !== "Unknown").length,
    units: scopeUnits.length,
    arrivals: active.filter((b) => b.from === date),
    departures: active.filter((b) => b.to === date),
    overdue: w.tasks.filter(
      (t) =>
        !t.archived &&
        t.status === "Open" &&
        t.due < date &&
        (!t.enquiryId || ids.has(t.enquiryId)),
    ),
    exceptions: es.filter((e) => e.consent !== "Recorded" || !e.propertyId || !e.from),
  };
}

function csvCell(value: unknown) {
  const s = String(value ?? "");
  return '"' + (/^[=+@\-\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
}

export function reportCsv(w: Workspace, f: Filters) {
  const rows = matchingEnquiries(w, f);
  return [
    [
      "ID",
      "Synthetic alias",
      "Property",
      "Zone",
      "Channel",
      "Created",
      "Stage",
      "Check-in",
      "Check-out",
      "Guests",
      "Budget INR",
    ],
    ...rows.map((e) => [
      e.id,
      e.alias,
      w.properties.find((p) => p.id === e.propertyId)?.name ?? "Unknown",
      w.properties.find((p) => p.id === e.propertyId)?.zone ?? "Unknown",
      e.channel,
      e.created,
      e.stage,
      e.from,
      e.to,
      e.guests,
      e.budget,
    ]),
  ]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}

export function dateWindow(from: string, count = 14) {
  return Array.from({ length: count }, (_, i) => format(addDays(parseISO(from), i), "yyyy-MM-dd"));
}
