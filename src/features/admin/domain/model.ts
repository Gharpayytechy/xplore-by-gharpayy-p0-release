import { canonicalListingUrl, cleanPropertyLink } from "@/config/public-handoffs";
import { availabilityError, durationError, reserved } from "@/features/admin/domain/availability";
import { blankEnquiry, duplicateEnquiry, enquiryError } from "@/features/admin/domain/enquiry";
import { quoteError } from "@/features/admin/domain/quotes";
import {
  blankProperty,
  type Booking,
  type Cell,
  type Cohort,
  completeness,
  type Enquiry,
  type Owner,
  type Property,
  propertyError,
  type Quote,
  type Rate,
  type Settings,
  stages,
  type Task,
  type Unit,
  type Workspace,
  workspaceSchema,
} from "@/features/admin/domain/workspace-schema";
import {
  applyFinance,
  type FinanceAction,
  isFinanceAction,
} from "@/features/finance/domain/finance-model";
import { money } from "@/features/finance/domain/money";
import { blankPricing } from "@/features/finance/domain/pricing";
import { id } from "@/lib/record-id";
import { addNights, days, today, validDate } from "@/lib/stay-dates";

export type Collection = "properties" | "units" | "enquiries" | "tasks" | "owners" | "cohorts";

export type Action =
  | FinanceAction
  | { type: "property"; value: Property }
  | { type: "unit"; value: Unit }
  | {
      type: "cells";
      unitId: string;
      from: string;
      to: string;
      state: Cell["state"];
      quantity: number;
      reason: string;
    }
  | { type: "enquiry"; value: Enquiry }
  | { type: "rate"; value: Rate }
  | { type: "quote"; value: Quote }
  | { type: "approveQuote"; id: string }
  | { type: "confirm"; quoteId: string }
  | { type: "booking"; id: string; status: Booking["status"]; to?: string; reason: string }
  | { type: "task"; value: Task }
  | { type: "owner"; value: Owner }
  | { type: "cohort"; value: Cohort }
  | { type: "settings"; value: Settings }
  | { type: "archive"; collection: Collection; id: string }
  | { type: "training" };

function upsert<T extends { id: string }>(values: T[], value: T) {
  return values.some((x) => x.id === value.id)
    ? values.map((x) => (x.id === value.id ? value : x))
    : [...values, value];
}

function fail(message: string): never {
  throw new Error(message);
}

export function applyAction(previous: Workspace, action: Action): Workspace {
  const w = structuredClone(previous);
  let entity = "workspace";
  if (
    "value" in action &&
    action.type !== "settings" &&
    ["enquiry", "owner", "cohort", "task"].includes(action.type)
  ) {
    const text = Object.entries(action.value)
      .filter(
        ([key, value]) =>
          ["alias", "area", "purpose", "reason", "contact", "name", "employer", "title"].includes(
            key,
          ) && typeof value === "string",
      )
      .map(([, value]) => String(value))
      .join("\n");
    if (
      /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(text) ||
      /\+?\d[\d ()-]{8,}\d/.test(text.replace(/\d{4}-\d{2}-\d{2}/g, ""))
    )
      fail(
        "Use synthetic aliases only. Phone numbers and email addresses are not allowed in training records.",
      );
  }
  if (isFinanceAction(action)) {
    entity = applyFinance(w, action);
    w.audit.push({
      id: id("audit"),
      at: new Date().toISOString(),
      actor: "Local operator (not authenticated)",
      action: action.type,
      entity,
    });
    return workspaceSchema.parse(w);
  }
  switch (action.type) {
    case "property": {
      const p = action.value;
      const err = propertyError(p);
      if (err) fail(err);
      if (
        p.state === "Published" &&
        (completeness(p).percent < 100 ||
          [
            "name",
            "zone",
            "locality",
            "landmark",
            "rooms",
            "amenities",
            "rules",
            "policy",
            "pgTier",
            "pgMin",
            "pgMax",
            "depositTerms",
            "cancellation",
            "photos",
          ].some(
            (field) =>
              !p.provenance[field]?.source.trim() || !validDate(p.provenance[field]?.checked ?? ""),
          ))
      )
        fail("Complete property fields and provenance before local publication.");
      w.properties = upsert(w.properties, p);
      entity = p.id;
      break;
    }
    case "unit": {
      const u = action.value;
      const p = w.properties.find((p) => p.id === u.propertyId && !p.archived);
      if (
        !p ||
        !p.rooms.includes(u.roomType) ||
        !u.name.trim() ||
        !Number.isInteger(u.capacity) ||
        u.capacity < 1 ||
        u.capacity > 50
      )
        fail("Select an active property, matching room type and capacity 1–50.");
      if (
        w.bookings.some((b) => b.unitId === u.id && b.status !== "Cancelled") &&
        w.units.some(
          (old) =>
            old.id === u.id &&
            (old.propertyId !== u.propertyId ||
              old.roomType !== u.roomType ||
              old.capacity !== u.capacity),
        )
      )
        fail("Room identity and capacity cannot change after reservations.");
      w.units = upsert(w.units, u);
      entity = u.id;
      break;
    }
    case "cells": {
      const u = w.units.find((u) => u.id === action.unitId && !u.archived);
      if (
        !u ||
        !validDate(action.from) ||
        !validDate(action.to) ||
        !days(action.from, action.to).length
      )
        fail("Select a room and a valid date range of up to 366 nights.");
      if (!Number.isInteger(action.quantity) || action.quantity < 0 || action.quantity > u.capacity)
        fail("Quantity must fit room capacity.");
      if (action.state === "Blocked" && !action.reason.trim())
        fail("A blackout reason is required.");
      for (const date of days(action.from, action.to)) {
        const used = reserved(w, u.id, date);
        if (used && (action.state !== "Confirmed" || action.quantity < used))
          fail(`Cannot override reserved inventory on ${date}.`);
        const c: Cell = {
          id: `${u.id}:${date}`,
          unitId: u.id,
          date,
          state: action.state,
          quantity: action.state === "Confirmed" ? action.quantity : 0,
          reason: action.reason,
        };
        w.cells = upsert(w.cells, c);
      }
      entity = u.id;
      break;
    }
    case "enquiry": {
      const e = action.value;
      const old = w.enquiries.find((x) => x.id === e.id);
      if (duplicateEnquiry(w, e)) fail("Duplicate enquiry: matching alias, property and dates.");
      const error = enquiryError(w, e);
      if (error) fail(error);
      if (["Confirmed", "Checked-in", "Checked-out"].includes(e.stage) && old?.stage !== e.stage)
        fail("Use the booking actions for confirmed and arrival stages.");
      if (old && old.stage !== e.stage) {
        if (e.stage === "Lost" && !e.reason.trim()) fail("Add a lost reason.");
        if (e.stage !== "Lost" && stages.indexOf(e.stage) !== stages.indexOf(old.stage) + 1)
          fail("Move to the next pipeline stage.");
        if (e.stage === "Quote" && !w.quotes.some((q) => q.enquiryId === e.id && !q.archived))
          fail("Create a quote before this stage.");
      }
      if (
        old &&
        w.bookings.some((b) => b.enquiryId === e.id && b.status !== "Cancelled") &&
        JSON.stringify({ ...old, owner: e.owner, reason: e.reason }) !== JSON.stringify(e)
      )
        fail("A booked enquiry cannot be rewritten; update its booking.");
      const p = w.properties.find((p) => p.id === e.propertyId);
      w.enquiries = upsert(w.enquiries, {
        ...e,
        propertyLink: p?.catalogueId
          ? canonicalListingUrl(p.catalogueId)
          : cleanPropertyLink(e.propertyLink),
      });
      entity = e.id;
      break;
    }
    case "rate": {
      const r = action.value;
      if (w.quotes.some((q) => q.rateId === r.id))
        fail("Rates used in quote history are immutable. Add a new rate record.");
      if (
        !w.units.some((u) => u.id === r.unitId && !u.archived) ||
        !validDate(r.from) ||
        !validDate(r.to) ||
        r.to <= r.from ||
        !Number.isFinite(r.nightly) ||
        r.nightly < 0 ||
        !r.source.trim()
      )
        fail("Rate needs a room, date range, non-negative amount and source.");
      w.rates = upsert(w.rates, r);
      entity = r.id;
      break;
    }
    case "quote": {
      const q = action.value;
      const error = quoteError(w, q);
      if (error) fail(error);
      if (w.quotes.some((x) => x.id === q.id)) fail("Save changes as a new quote version.");
      const version =
        1 +
        Math.max(0, ...w.quotes.filter((x) => x.enquiryId === q.enquiryId).map((x) => x.version));
      w.quotes.push({ ...q, version, approved: false });
      w.enquiries = w.enquiries.map((e) => (e.id === q.enquiryId ? { ...e, stage: "Quote" } : e));
      entity = q.id;
      break;
    }
    case "approveQuote": {
      const q = w.quotes.find((q) => q.id === action.id && !q.archived);
      if (!q) fail("Quote not found.");
      const error = quoteError(w, q);
      if (error) fail(error);
      q.approved = true;
      if (q.finance) q.finance.status = "Approved";
      entity = q.id;
      break;
    }
    case "confirm": {
      const q = w.quotes.find((q) => q.id === action.quoteId && !q.archived);
      if (!q || !q.approved) fail("Explicitly approve a quote first.");
      const error = quoteError(w, q);
      if (error) fail(error);
      if (w.bookings.some((b) => b.enquiryId === q.enquiryId && b.status !== "Cancelled"))
        fail("This enquiry already has a reservation.");
      const b: Booking = {
        id: id("booking"),
        archived: false,
        enquiryId: q.enquiryId,
        quoteId: q.id,
        unitId: q.unitId,
        from: q.from,
        to: q.to,
        quantity: q.quantity,
        status: "Confirmed",
        reason: "Explicit local staff action",
        created: today(),
      };
      w.bookings.push(b);
      w.enquiries = w.enquiries.map((e) =>
        e.id === q.enquiryId ? { ...e, stage: "Confirmed" } : e,
      );
      entity = b.id;
      break;
    }
    case "booking": {
      const b = w.bookings.find((b) => b.id === action.id && !b.archived);
      if (!b) fail("Booking not found.");
      if (action.to && action.to !== b.to) {
        if (b.status !== "Confirmed" && b.status !== "Checked-in")
          fail("Only active bookings can be extended.");
        if (action.to <= b.to) fail("Extension must move checkout later.");
        if (!action.reason.trim()) fail("Record agreed extension terms and reason.");
        const error = availabilityError(w, b.unitId, b.from, action.to, b.quantity, b.id);
        if (error) fail(error);
        b.to = action.to;
      } else if (action.status === "Checked-in") {
        if (b.status !== "Confirmed") fail("Only confirmed reservations can check in.");
        if (today() < b.from || today() >= b.to)
          fail("Check-in is only allowed within reservation dates.");
        b.status = "Checked-in";
      } else if (action.status === "Checked-out") {
        if (b.status !== "Checked-in") fail("Check in before checkout.");
        b.status = "Checked-out";
      } else if (action.status === "Cancelled") {
        if (b.status === "Checked-out" || b.status === "Cancelled")
          fail("This reservation cannot be cancelled.");
        if (!action.reason.trim()) fail("Cancellation reason is required.");
        b.status = "Cancelled";
      } else fail("No valid booking change.");
      b.reason = action.reason;
      w.enquiries = w.enquiries.map((e) =>
        e.id === b.enquiryId
          ? { ...e, to: b.to, stage: b.status === "Cancelled" ? "Lost" : b.status }
          : e,
      );
      entity = b.id;
      break;
    }
    case "task": {
      if (
        !action.value.title.trim() ||
        !validDate(action.value.due) ||
        !w.settings.team.includes(action.value.owner) ||
        (action.value.enquiryId && !w.enquiries.some((e) => e.id === action.value.enquiryId))
      )
        fail("Task title, owner and due date required.");
      w.tasks = upsert(w.tasks, action.value);
      entity = action.value.id;
      break;
    }
    case "owner": {
      const o = action.value;
      if (!o.alias.trim() || !w.properties.some((p) => p.id === o.propertyId && !p.archived))
        fail("Synthetic owner alias and active property required.");
      if (o.status === "Ready" && (!o.agreement || !o.identity || !o.photos || !o.terms))
        fail("Complete all agreement checks first.");
      w.owners = upsert(w.owners, o);
      entity = o.id;
      break;
    }
    case "cohort": {
      const c = action.value;
      const error = durationError(c.from, c.to);
      if (error) fail(error);
      if (
        !c.name.trim() ||
        !c.employer.trim() ||
        !Number.isInteger(c.members) ||
        c.members < 1 ||
        c.allowance < 0 ||
        !Number.isFinite(c.allowance)
      )
        fail("Use a synthetic cohort, employer alias, member count and valid allowance.");
      if (c.propertyId && !w.properties.some((p) => p.id === c.propertyId && !p.archived))
        fail("Selected cohort property does not exist.");
      if (c.quoteId && !w.quotes.some((q) => q.id === c.quoteId && !q.archived))
        fail("Linked quote does not exist.");
      if (
        c.approval === "Approved" &&
        (!c.quoteId || !w.quotes.some((q) => q.id === c.quoteId && q.approved))
      )
        fail("Local approval requires an approved quote.");
      w.cohorts = upsert(w.cohorts, c);
      entity = c.id;
      break;
    }
    case "settings": {
      const s = action.value;
      if (
        !s.zones.length ||
        !s.team.length ||
        !/^\d{2}:\d{2}$/.test(s.open) ||
        !/^\d{2}:\d{2}$/.test(s.close) ||
        s.close <= s.open ||
        !/^[1-9]\d{7,14}$/.test(s.routing)
      )
        fail("Set zones, synthetic operators, business hours and valid routing number.");
      w.settings = s;
      break;
    }
    case "archive": {
      const list = w[action.collection];
      const target = list.find((x) => x.id === action.id);
      if (!target) fail("Record not found.");
      if (
        action.collection === "properties" &&
        w.bookings.some(
          (b) =>
            w.units.some((u) => u.propertyId === target.id && u.id === b.unitId) &&
            !["Cancelled", "Checked-out"].includes(b.status),
        )
      )
        fail("Resolve active reservations before archiving a property.");
      if (
        action.collection === "units" &&
        w.bookings.some(
          (b) => b.unitId === target.id && !["Cancelled", "Checked-out"].includes(b.status),
        )
      )
        fail("Resolve reservations before archiving a room.");
      if (
        action.collection === "enquiries" &&
        w.bookings.some(
          (b) => b.enquiryId === target.id && !["Cancelled", "Checked-out"].includes(b.status),
        )
      )
        fail("Resolve reservations before archiving an enquiry.");
      target.archived = true;
      entity = target.id;
      break;
    }
    case "training": {
      if (w.properties.length || w.enquiries.length)
        fail("Reset before loading the isolated training records.");
      const p = blankProperty();
      Object.assign(p, {
        name: "Training House A",
        locality: "Training locality East",
        zone: "East",
        amenities: "Training WiFi checklist",
        rules: "Training quiet-hours agreement",
        policy: "Training check-in 10:00 / out 10:00",
        pgTier: "Unknown",
        depositTerms: "Training refundable deposit terms",
        cancellation: "Training cancellation terms",
        landmark: "Training landmark — no real location",
      });
      for (const field of [
        "name",
        "locality",
        "zone",
        "rooms",
        "amenities",
        "rules",
        "policy",
        "pgTier",
        "pgMin",
        "pgMax",
        "depositTerms",
        "cancellation",
        "landmark",
        "photos",
      ])
        p.provenance[field] = {
          source: "Local synthetic fixture",
          checked: today(),
          note: "Not real operational data",
        };
      w.properties.push(p);
      const u: Unit = {
        id: id("unit"),
        propertyId: p.id,
        name: "Training room 01",
        roomType: "Private",
        kind: "Room",
        capacity: 1,
        archived: false,
      };
      w.units.push(u);
      const start = today();
      for (const date of days(start, addNights(start, 60)))
        w.cells.push({
          id: `${u.id}:${date}`,
          unitId: u.id,
          date,
          state: "Confirmed",
          quantity: 1,
          reason: "Synthetic training coverage",
        });
      w.rates.push({
        id: id("rate"),
        unitId: u.id,
        from: start,
        to: addNights(start, 60),
        nightly: 1000,
        approved: true,
        source: "Synthetic training rate — not Gharpayy pricing",
      });
      w.enquiries.push({
        ...blankEnquiry(),
        alias: "Training guest A",
        propertyId: p.id,
        area: p.locality,
        room: "Private",
        from: start,
        to: addNights(start, 5),
        consent: "Recorded",
        purpose: "Training exercise",
      });
      w.finance.pricing = w.rates.map((r) => ({
        ...blankPricing(r.unitId),
        id: r.id,
        from: r.from,
        to: r.to,
        nightly: money(r.nightly.toFixed(2)),
        approved: r.approved,
        source: r.source,
        validUntil: r.to,
      }));
      break;
    }
  }
  w.audit.push({
    id: id("audit"),
    at: new Date().toISOString(),
    actor: "Local operator (not authenticated)",
    action: action.type,
    entity,
  });
  return workspaceSchema.parse(w);
}
