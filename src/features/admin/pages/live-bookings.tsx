import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import { extensionCandidates } from "@/features/admin/live/forms";
import {
  type Row,
  eligibleQuote,
  inr,
  istDisplay,
  nights,
  quoteStatus,
  text,
  usePermissions,
} from "@/features/admin/live/commercial";
import { useProperties } from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  Details,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  LivePage,
  Loading,
  Table,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

type Pending = { kind: "cancel" | "extend"; booking: Row } | null;

export function LiveBookingsPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [quotes, setQuotes] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const properties = useProperties(units.map((u) => u["propertyId"]));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [quoteId, setQuoteId] = useState("");
  const [pending, setPending] = useState<Pending>(null);
  const [reason, setReason] = useState("");
  const [extensionQuoteId, setExtensionQuoteId] = useState("");
  const [cells, setCells] = useState<Row[]>([]);
  const fail = (e: unknown, fallback: string) =>
    setError(e instanceof ApiError ? e.message : fallback);

  const load = useCallback(async () => {
    try {
      const [bookings, offers] = await Promise.all([
        api<Row[]>("/bookings"),
        can("quotes.view") ? api<Row[]>("/quotes") : Promise.resolve([] as Row[]),
      ]);
      setRows(bookings);
      setQuotes(offers);
      setError("");
    } catch (e) {
      fail(e, "Unable to load bookings.");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
    void Promise.all([api<{ units: Row[] }>("/units").then((r) => setUnits(r.units))]).catch(
      () => undefined,
    );
  }, [load]);

  const unitLabel = (unitId: unknown) => {
    const unit = units.find((u) => u._id === text(unitId));
    const property = properties.find((p) => p._id === text(unit?.["propertyId"]));
    return `${text(property?.["name"]) || "Property"} · ${text(unit?.["name"]) || text(unitId)}`;
  };
  const booked = useMemo(
    () =>
      new Set(rows.filter((b) => text(b["status"]) !== "Cancelled").map((b) => text(b["quoteId"]))),
    [rows],
  );
  // Confirmable quotes: eligible and not already reserved.
  const confirmable = quotes.filter((q) => eligibleQuote(q) && !booked.has(q._id));
  const selected = confirmable.find((q) => q._id === quoteId);

  const showAvailability = async (unitId: unknown, from: string, to: string) => {
    try {
      setCells(await api<Row[]>(`/availability?unitId=${text(unitId)}&from=${from}&to=${to}`));
    } catch {
      setCells([]);
    }
  };

  const run = async (path: string, body: object, message: string, after?: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await api(path, "POST", body);
      setNotice(message);
      setError("");
      await load();
      await after?.();
      return true;
    } catch (e) {
      fail(
        e,
        "The action could not be completed. Inventory may be unavailable or the record changed.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  const extendBooking = pending?.kind === "extend" ? pending.booking : null;
  const candidates = extendBooking ? extensionCandidates(extendBooking, quotes, rows) : [];
  const extension = candidates.find((q) => q._id === extensionQuoteId);

  const [availabilityFor, setAvailabilityFor] = useState<Row | null>(null);
  const openConfirm = () => (setError(""), setConfirming(true), setQuoteId(""), setNotice(""));
  const closePending = () => (
    setPending(null),
    setReason(""),
    setExtensionQuoteId(""),
    setError("")
  );
  const dialogOpen = confirming || pending !== null;

  return (
    <LivePage
      title="Bookings"
      description="Reservations are confirmed from approved quotations; dates, unit and quantity come from the quote."
      actions={
        can("bookings.manage") && (
          <Button onClick={openConfirm}>
            <Plus /> Confirm booking
          </Button>
        )
      }
    >
      <Feedback
        error={dialogOpen ? "" : error}
        notice={notice}
        onDismiss={() => (setError(""), setNotice(""))}
      />
      {loading ? (
        <Loading label="Loading bookings…" />
      ) : !rows.length ? (
        <EmptyState
          title="No bookings yet"
          description="Confirm a booking from an approved, unexpired quotation to reserve inventory."
          action={
            can("bookings.manage") && (
              <Button variant="outline" onClick={openConfirm}>
                <Plus /> Confirm booking
              </Button>
            )
          }
        />
      ) : (
        <Table headers={["Property and unit", "Stay", "Quantity", "Status", "Note", ""]}>
          {rows.map((row) => {
            const status = text(row["status"]);
            return (
              <tr key={row._id}>
                <td>
                  <Cell primary={unitLabel(row["unitId"])} />
                </td>
                <td className="ops-nowrap">
                  <Cell
                    primary={`${text(row["checkIn"])} → ${text(row["checkOut"])}`}
                    secondary={`${nights(text(row["checkIn"]), text(row["checkOut"]))} nights`}
                  />
                </td>
                <td className="ops-num">{text(row["quantity"])}</td>
                <td>
                  <Badge>{status}</Badge>
                </td>
                <td>{text(row["reason"]) || "—"}</td>
                <Actions>
                  {can("bookings.manage") && status === "Confirmed" && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void run(`/bookings/${row._id}/check-in`, {}, "Checked in.")}
                    >
                      Check in
                    </Button>
                  )}
                  {can("bookings.manage") && status === "Checked-in" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(`/bookings/${row._id}/check-out`, {}, "Checked out.")
                        }
                      >
                        Check out
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => (
                          setError(""),
                          setPending({ kind: "extend", booking: row }),
                          setExtensionQuoteId(""),
                          setCells([])
                        )}
                      >
                        Extend
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAvailabilityFor(row);
                      void showAvailability(
                        row["unitId"],
                        text(row["checkIn"]),
                        text(row["checkOut"]),
                      );
                    }}
                  >
                    Availability
                  </Button>
                  {can("bookings.manage") && ["Confirmed", "Checked-in"].includes(status) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => (setError(""), setPending({ kind: "cancel", booking: row }))}
                    >
                      Cancel
                    </Button>
                  )}
                </Actions>
              </tr>
            );
          })}
        </Table>
      )}

      <FormDialog
        open={confirming}
        title="Confirm booking"
        description="Dates, unit and quantity come from the quotation. Inventory is reserved on confirmation."
        error={error}
        busy={busy}
        disabled={!selected}
        submitLabel="Confirm reservation"
        onClose={() => (setConfirming(false), setError(""))}
        onSubmit={() =>
          void run("/bookings", { quoteId }, "Booking confirmed and inventory reserved.").then(
            (ok) => ok && setConfirming(false),
          )
        }
      >
        <Field label="Approved quotation">
          <Choice value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
            <option value="">Select an eligible quotation</option>
            {confirmable.map((q) => (
              <option key={q._id} value={q._id}>
                {text(q["seriesNumber"])} v{text(q["version"])} · {unitLabel(q["unitId"])} ·{" "}
                {text(q["checkIn"])} → {text(q["checkOut"])}
              </option>
            ))}
          </Choice>
        </Field>
        {!confirmable.length && (
          <p className="ops-note mt-3">
            No approved, unexpired and unreserved quotations are available.
          </p>
        )}
        {selected && (
          <div className="mt-4">
            <Details
              items={[
                ["Property and unit", unitLabel(selected["unitId"])],
                [
                  "Stay",
                  `${text(selected["checkIn"])} → ${text(selected["checkOut"])} (${nights(text(selected["checkIn"]), text(selected["checkOut"]))} nights)`,
                ],
                ["Quantity", text(selected["quantity"])],
                ["Expires", istDisplay(selected["expiresAt"])],
                [
                  "Total",
                  inr(((selected["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"]),
                ],
                ["Quotation", quoteStatus(selected)],
              ]}
            />
          </div>
        )}
      </FormDialog>

      <FormDialog
        open={pending !== null}
        title={pending?.kind === "cancel" ? "Cancel booking" : "Extend stay"}
        description={
          pending
            ? `${unitLabel(pending.booking["unitId"])} · ${text(pending.booking["checkIn"])} → ${text(pending.booking["checkOut"])} · quantity ${text(pending.booking["quantity"])}`
            : undefined
        }
        error={error}
        busy={busy}
        disabled={!reason.trim() || (pending?.kind === "extend" && !extension)}
        submitLabel={pending?.kind === "cancel" ? "Cancel booking" : "Extend stay"}
        onClose={closePending}
        onSubmit={() => {
          if (!pending) return;
          const b = pending.booking;
          if (pending.kind === "cancel")
            void run(
              `/bookings/${b._id}/cancel`,
              { reason: reason.trim() },
              "Booking cancelled; inventory released.",
            ).then((ok) => ok && closePending());
          else
            void run(
              `/bookings/${b._id}/extend`,
              { quoteId: extensionQuoteId, reason: reason.trim() },
              "Stay extended; additional nights reserved.",
            ).then((ok) => ok && closePending());
        }}
      >
        {pending?.kind === "extend" && (
          <>
            <Field label="Extension quotation (starts at current checkout)">
              <Choice
                value={extensionQuoteId}
                onChange={(e) => {
                  setExtensionQuoteId(e.target.value);
                  const q = candidates.find((x) => x._id === e.target.value);
                  if (q)
                    void showAvailability(q["unitId"], text(q["checkIn"]), text(q["checkOut"]));
                }}
              >
                <option value="">Select an eligible extension quotation</option>
                {candidates.map((q) => (
                  <option key={q._id} value={q._id}>
                    {text(q["seriesNumber"])} v{text(q["version"])} · {text(q["checkIn"])} →{" "}
                    {text(q["checkOut"])}
                  </option>
                ))}
              </Choice>
            </Field>
            {!candidates.length && (
              <p className="ops-note mt-3">
                No eligible extension quotation. Create and approve a quotation for the same
                enquiry, unit and quantity starting on {text(pending.booking["checkOut"])}.
              </p>
            )}
            {extension && (
              <div className="mt-4">
                <Details
                  items={[
                    ["Current checkout", text(pending.booking["checkOut"])],
                    ["Proposed checkout", text(extension["checkOut"])],
                    [
                      "Additional nights",
                      nights(text(extension["checkIn"]), text(extension["checkOut"])),
                    ],
                    ["Quotation expires", istDisplay(extension["expiresAt"])],
                  ]}
                />
                <AvailabilityCells cells={cells} />
              </div>
            )}
          </>
        )}
        <div className="mt-4">
          <Field label="Reason (required)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} required />
          </Field>
        </div>
      </FormDialog>

      <FormDialog
        open={availabilityFor !== null}
        wide
        title="Availability for this stay"
        description={availabilityFor ? unitLabel(availabilityFor["unitId"]) : undefined}
        onClose={() => (setAvailabilityFor(null), setCells([]))}
      >
        <AvailabilityCells cells={cells} />
      </FormDialog>
    </LivePage>
  );
}

function AvailabilityCells({ cells }: { cells: Row[] }) {
  if (!cells.length)
    return (
      <EmptyState
        title="No availability records"
        description="Days without records are treated as unknown."
      />
    );
  return (
    <div className="ops-day-strip">
      {cells.map((c) => {
        const state = text(c["state"]);
        return (
          <div
            key={text(c["_id"]) || text(c["day"])}
            className={`ops-cell ${state === "Confirmed" ? "known" : state === "Blocked" ? "blocked" : ""}`}
          >
            <strong>{text(c["day"]).slice(5)}</strong>
            <span>{state}</span>
            <small>
              {text(c["reservedCount"] ?? 0)} / {text(c["capacity"])} reserved
            </small>
          </div>
        );
      })}
    </div>
  );
}
