import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  ActionIcon,
  CreateButton,
  Editor,
  Empty,
  Field,
  PageHeading,
  PropertySelect,
} from "@/features/admin/components/admin-ui";
import { reserved } from "@/features/admin/domain/availability";
import { dateWindow } from "@/features/admin/domain/reporting";
import type { Cell, Unit } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { PricingPanel } from "@/features/finance/components/pricing-panel";
import { id } from "@/lib/record-id";
import { addNights, today } from "@/lib/stay-dates";
import { Pencil } from "lucide-react";
import { useState } from "react";

export function InventoryPage() {
  const { w, dispatch, filters } = useAdmin();
  const [start, setStart] = useState(today());
  const [draft, setDraft] = useState<Unit | null>(null);
  const [range, setRange] = useState<{
    unitId: string;
    from: string;
    to: string;
    state: Cell["state"];
    quantity: number;
    reason: string;
  } | null>(null);
  const dates = dateWindow(start || today(), 14);
  const units = w.units.filter(
    (u) =>
      !u.archived &&
      (!filters.property || u.propertyId === filters.property) &&
      (!filters.zone ||
        w.properties.some((p) => p.id === u.propertyId && p.zone === filters.zone)) &&
      u.name.toLowerCase().includes(filters.query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        eyebrow="LOCAL TRAINING"
        title="Inventory"
        description="Browser-local training for rooms, beds and date coverage. Use synthetic records. Checkout dates are exclusive."
        action={
          <CreateButton
            label="Add room or bed"
            onClick={() =>
              setDraft({
                id: id("unit"),
                propertyId: w.properties.find((p) => !p.archived)?.id ?? "",
                name: "",
                roomType: "Private",
                kind: "Room",
                capacity: 1,
                archived: false,
              })
            }
          />
        }
      />
      <Toolbar />
      <PricingPanel units={units} start={start || today()} />
      <div className="ops-subbar">
        <label>
          Calendar starts
          <Input
            type="date"
            aria-label="Calendar starts"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <div className="ops-legend">
          <span className="known">Confirmed</span>
          <span>Unknown</span>
          <span className="blocked">Blocked</span>
        </div>
      </div>
      {units.length ? (
        <div className="ops-calendar-scroll" tabIndex={0}>
          <table className="ops-calendar">
            <thead>
              <tr>
                <th>Room / bed</th>
                {dates.map((d) => (
                  <th key={d}>{d.slice(5)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {units.map((u) => (
                <tr key={u.id}>
                  <th>
                    <strong>{u.name}</strong>
                    <small>
                      {w.properties.find((p) => p.id === u.propertyId)?.name} · {u.roomType} ·
                      capacity {u.capacity}
                    </small>
                    <div className="flex gap-1">
                      <ActionIcon
                        title={`Edit ${u.name}`}
                        onClick={() => setDraft(structuredClone(u))}
                      >
                        <Pencil />
                      </ActionIcon>
                      <Button
                        variant="link"
                        size="sm"
                        onClick={() =>
                          setRange({
                            unitId: u.id,
                            from: start,
                            to: addNights(start, 14),
                            state: "Confirmed",
                            quantity: u.capacity,
                            reason: "",
                          })
                        }
                      >
                        Set range
                      </Button>
                    </div>
                  </th>
                  {dates.map((date) => {
                    const c = w.cells.find((c) => c.unitId === u.id && c.date === date);
                    const used = reserved(w, u.id, date);
                    return (
                      <td key={date}>
                        <Button
                          variant="ghost"
                          className={`ops-cell ${c?.state === "Confirmed" ? "known" : c?.state === "Blocked" ? "blocked" : ""}`}
                          title={`${u.name} ${date}: ${c?.state ?? "Unknown"}`}
                          onClick={() =>
                            setRange({
                              unitId: u.id,
                              from: date,
                              to: addNights(date, 1),
                              state: c?.state ?? "Unknown",
                              quantity: c?.quantity ?? u.capacity,
                              reason: c?.reason ?? "",
                            })
                          }
                        >
                          <span>
                            {c?.state === "Confirmed"
                              ? `${c.quantity - used}/${c.quantity}`
                              : c?.state === "Blocked"
                                ? "—"
                                : "?"}
                          </span>
                          {used > 0 && <small>{used} held</small>}
                        </Button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty title="Add a property, then its rooms or beds" />
      )}
      <Editor
        open={Boolean(draft)}
        title="Room / bed configuration"
        onClose={() => setDraft(null)}
        onSave={() => {
          if (draft && dispatch({ type: "unit", value: draft })) setDraft(null);
        }}
      >
        {draft && (
          <div className="ops-form-grid">
            <Field label="Room or bed name">
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label="Property">
              <PropertySelect
                value={draft.propertyId}
                onChange={(propertyId) =>
                  setDraft({
                    ...draft,
                    propertyId,
                    roomType: w.properties.find((p) => p.id === propertyId)?.rooms[0] ?? "",
                  })
                }
              />
            </Field>
            <Field label="Room type">
              <select
                value={draft.roomType}
                onChange={(e) => setDraft({ ...draft, roomType: e.target.value })}
              >
                {w.properties
                  .find((p) => p.id === draft.propertyId)
                  ?.rooms.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
              </select>
            </Field>
            <Field label="Inventory kind">
              <select
                value={draft.kind}
                onChange={(e) => setDraft({ ...draft, kind: e.target.value as Unit["kind"] })}
              >
                <option>Room</option>
                <option>Bed</option>
              </select>
            </Field>
            <Field label="Capacity (quantity)">
              <Input
                type="number"
                min="1"
                max="50"
                value={draft.capacity}
                onChange={(e) => setDraft({ ...draft, capacity: Number(e.target.value) })}
              />
            </Field>
          </div>
        )}
      </Editor>
      <Editor
        open={Boolean(range)}
        title="Set date availability / blackout"
        onClose={() => setRange(null)}
        onSave={() => {
          if (range && dispatch({ type: "cells", ...range })) setRange(null);
        }}
      >
        {range && (
          <div className="ops-form-grid">
            <Field label="Start date">
              <Input
                type="date"
                value={range.from}
                onChange={(e) => setRange({ ...range, from: e.target.value })}
              />
            </Field>
            <Field label="End date (exclusive)">
              <Input
                type="date"
                value={range.to}
                onChange={(e) => setRange({ ...range, to: e.target.value })}
              />
            </Field>
            <Field label="Availability state">
              <select
                value={range.state}
                onChange={(e) => setRange({ ...range, state: e.target.value as Cell["state"] })}
              >
                <option>Confirmed</option>
                <option>Unknown</option>
                <option>Blocked</option>
              </select>
            </Field>
            <Field label="Per-date quantity">
              <Input
                type="number"
                min="0"
                value={range.quantity}
                onChange={(e) => setRange({ ...range, quantity: Number(e.target.value) })}
              />
            </Field>
            <Field label="Reason / blackout terms">
              <Textarea
                value={range.reason}
                onChange={(e) => setRange({ ...range, reason: e.target.value })}
              />
            </Field>
          </div>
        )}
      </Editor>
    </>
  );
}
