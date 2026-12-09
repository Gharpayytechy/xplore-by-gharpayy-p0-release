import { useState } from "react";
import { CalendarRange } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import {
  type Row,
  addDays,
  businessToday,
  text,
  usePermissions,
  validDay,
} from "@/features/admin/live/commercial";
import { useProperties, useUnits } from "@/features/admin/live/lookups";
import {
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  Section,
  UnitSelect,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

const states = ["Confirmed", "Unknown", "Blocked"] as const;

/** Date-wise capacity for one unit, shown as the original console calendar cells. */
export function LiveAvailabilityPage() {
  const can = usePermissions();
  const units = useUnits();
  const properties = useProperties(units.map((u) => u["propertyId"]));
  const [unitId, setUnitId] = useState("");
  const [from, setFrom] = useState(businessToday());
  const [to, setTo] = useState(addDays(businessToday(), 14));
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<{ state: string; capacity: string } | null>(null);
  const [formError, setFormError] = useState("");
  const rangeOk = validDay(from) && validDay(to) && from < to;

  const load = async () => {
    if (!unitId) return setError("Select a room or bed.");
    if (!rangeOk) return setError("Choose a valid range: the end date must follow the start.");
    try {
      setRows(
        await api<Row[]>(
          `/availability?unitId=${encodeURIComponent(unitId)}&from=${from}&to=${to}`,
        ),
      );
      setError("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load availability.");
    }
  };
  const save = async () => {
    if (!edit || busy) return;
    const capacity = Number(edit.capacity);
    if (!Number.isInteger(capacity) || capacity < 0)
      return setFormError("Capacity must be a whole number of 0 or more.");
    setBusy(true);
    try {
      await api("/availability/range", "POST", { unitId, from, to, state: edit.state, capacity });
      setEdit(null);
      setNotice("Availability updated for the selected range.");
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "Unable to update availability.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ops-live">
      <Section
        title="Availability"
        description="Date-wise capacity and blackouts. The end date is exclusive."
        actions={
          can("availability.manage") && (
            <Button
              variant="outline"
              disabled={!unitId || !rangeOk}
              onClick={() => {
                setFormError("");
                setEdit({ state: "Confirmed", capacity: "1" });
              }}
            >
              <CalendarRange /> Update range
            </Button>
          )
        }
      >
        <div className="ops-toolbar">
          <label>
            Room or bed
            <UnitSelect units={units} properties={properties} value={unitId} onChange={setUnitId} />
          </label>
          <label>
            From
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <div className="ops-toolbar-end">
            <Button onClick={() => void load()}>Show availability</Button>
          </div>
        </div>
        <Feedback error={error} notice={notice} onDismiss={() => (setError(""), setNotice(""))} />
        {rows === null ? (
          <EmptyState
            title="Select a room or bed"
            description="Choose a unit and date range to see its day-by-day capacity."
          />
        ) : !rows.length ? (
          <EmptyState
            title="No availability recorded"
            description="Days without records are treated as unknown and cannot be booked."
          />
        ) : (
          <>
            <div className="ops-legend" aria-label="Legend">
              <span className="known">Confirmed</span>
              <span>Unknown</span>
              <span className="blocked">Blocked</span>
            </div>
            <div className="ops-day-strip">
              {rows.map((row) => {
                const state = text(row["state"]);
                return (
                  <div
                    key={text(row["_id"]) || text(row["day"])}
                    className={`ops-cell ${state === "Confirmed" ? "known" : state === "Blocked" ? "blocked" : ""}`}
                  >
                    <strong>{text(row["day"]).slice(5)}</strong>
                    <span>{state}</span>
                    <small>
                      {text(row["reservedCount"] ?? 0)} / {text(row["capacity"])} reserved
                    </small>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </Section>
      <FormDialog
        open={edit !== null}
        title="Update availability range"
        description={`Applies to every day from ${from} up to (not including) ${to}.`}
        error={formError}
        busy={busy}
        submitLabel="Update range"
        onClose={() => setEdit(null)}
        onSubmit={() => void save()}
      >
        {edit && (
          <FormGrid>
            <Field label="State">
              <Choice
                value={edit.state}
                onChange={(e) => setEdit({ ...edit, state: e.target.value })}
              >
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Choice>
            </Field>
            <Field label="Capacity">
              <Input
                type="number"
                min={0}
                value={edit.capacity}
                onChange={(e) => setEdit({ ...edit, capacity: e.target.value })}
              />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </div>
  );
}
