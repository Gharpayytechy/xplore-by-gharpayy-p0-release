import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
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

type Pending = { kind: "cancel" | "extend"; booking: Row } | null;

export function LiveBookingsPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [quotes, setQuotes] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [properties, setProperties] = useState<Row[]>([]);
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
    void Promise.all([
      api<{ units: Row[] }>("/units").then((r) => setUnits(r.units)),
      api<{ properties: Row[] }>("/properties").then((r) => setProperties(r.properties)),
    ]).catch(() => undefined);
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

  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Bookings</h1>
      <p>
        Reservations are confirmed from approved quotations; dates, unit and quantity come from the
        quote.
      </p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {can("bookings.manage") && !confirming && (
        <Button onClick={() => (setConfirming(true), setQuoteId(""), setNotice(""))}>
          Confirm booking
        </Button>
      )}

      {confirming && (
        <section className="framed-tool profile-form" aria-label="Confirm booking">
          <label className="field-label">
            Approved quotation
            <select value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
              <option value="">Select an eligible quotation</option>
              {confirmable.map((q) => (
                <option key={q._id} value={q._id}>
                  {text(q["seriesNumber"])} v{text(q["version"])} · {unitLabel(q["unitId"])} ·{" "}
                  {text(q["checkIn"])} → {text(q["checkOut"])}
                </option>
              ))}
            </select>
          </label>
          {!confirmable.length && (
            <p>No approved, unexpired and unreserved quotations are available.</p>
          )}
          {selected && (
            <dl aria-label="Booking details from quotation">
              <dt>Property and unit</dt>
              <dd>{unitLabel(selected["unitId"])}</dd>
              <dt>Stay</dt>
              <dd>
                {text(selected["checkIn"])} → {text(selected["checkOut"])} (
                {nights(text(selected["checkIn"]), text(selected["checkOut"]))} nights, checkout
                exclusive)
              </dd>
              <dt>Quantity</dt>
              <dd>{text(selected["quantity"])}</dd>
              <dt>Quotation</dt>
              <dd>
                {quoteStatus(selected)} · expires {istDisplay(selected["expiresAt"])} · total{" "}
                {inr(((selected["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"])}
              </dd>
            </dl>
          )}
          <div className="hero-actions">
            <Button
              disabled={!selected || busy}
              onClick={() =>
                void run(
                  "/bookings",
                  { quoteId },
                  "Booking confirmed and inventory reserved.",
                ).then((ok) => ok && setConfirming(false))
              }
            >
              Confirm reservation
            </Button>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {pending && (
        <section
          className="framed-tool profile-form"
          aria-label={pending.kind === "cancel" ? "Cancel booking" : "Extend booking"}
        >
          <h2>{pending.kind === "cancel" ? "Cancel booking" : "Extend stay"}</h2>
          <p>
            {unitLabel(pending.booking["unitId"])} · {text(pending.booking["checkIn"])} →{" "}
            {text(pending.booking["checkOut"])} · qty {text(pending.booking["quantity"])}
          </p>
          {pending.kind === "extend" && (
            <>
              <label className="field-label">
                Extension quotation (starts at current checkout)
                <select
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
                </select>
              </label>
              {!candidates.length && (
                <p>
                  No eligible extension quotation. Create and approve a quotation for the same
                  enquiry, unit and quantity starting on {text(pending.booking["checkOut"])}.
                </p>
              )}
              {extension && (
                <dl aria-label="Extension summary">
                  <dt>Current checkout</dt>
                  <dd>{text(pending.booking["checkOut"])}</dd>
                  <dt>Proposed checkout</dt>
                  <dd>{text(extension["checkOut"])}</dd>
                  <dt>Additional nights</dt>
                  <dd>{nights(text(extension["checkIn"]), text(extension["checkOut"]))}</dd>
                  <dt>Quotation</dt>
                  <dd>
                    {quoteStatus(extension)} · expires {istDisplay(extension["expiresAt"])}
                  </dd>
                  <dt>Availability for additional nights</dt>
                  <dd>
                    {cells.length
                      ? cells
                          .map(
                            (c) =>
                              `${text(c["day"])}: ${text(c["state"])} ${text(c["reservedCount"])}/${text(c["capacity"])}`,
                          )
                          .join(" · ")
                      : "No availability records (treated as unknown)."}
                  </dd>
                </dl>
              )}
            </>
          )}
          <label className="field-label">
            Reason
            <Input value={reason} onChange={(e) => setReason(e.target.value)} required />
          </label>
          <div className="hero-actions">
            <Button
              disabled={busy || !reason.trim() || (pending.kind === "extend" && !extension)}
              onClick={() => {
                const b = pending.booking;
                const done = () => (setPending(null), setReason(""), setExtensionQuoteId(""));
                if (pending.kind === "cancel")
                  void run(
                    `/bookings/${b._id}/cancel`,
                    { reason: reason.trim() },
                    "Booking cancelled; inventory released.",
                  ).then((ok) => ok && done());
                else
                  void run(
                    `/bookings/${b._id}/extend`,
                    { quoteId: extensionQuoteId, reason: reason.trim() },
                    "Stay extended; additional nights reserved.",
                    () =>
                      showAvailability(
                        b["unitId"],
                        text(b["checkIn"]),
                        text(extension?.["checkOut"]),
                      ),
                  ).then((ok) => ok && done());
              }}
            >
              {pending.kind === "cancel" ? "Cancel booking" : "Extend stay"}
            </Button>
            <Button variant="outline" onClick={() => (setPending(null), setReason(""))}>
              Close
            </Button>
          </div>
        </section>
      )}

      {loading ? (
        <p role="status">Loading…</p>
      ) : !rows.length ? (
        <p>No bookings yet.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => {
            const status = text(row["status"]);
            return (
              <article key={row._id} className="ops-row-actions">
                <div>
                  <strong>{unitLabel(row["unitId"])}</strong>
                  <small>
                    {status} · {text(row["checkIn"])} → {text(row["checkOut"])} · qty{" "}
                    {text(row["quantity"])}
                    {row["reason"] ? ` · ${text(row["reason"])}` : ""}
                  </small>
                </div>
                {can("bookings.manage") && status === "Confirmed" && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void run(`/bookings/${row._id}/check-in`, {}, "Checked in.")}
                  >
                    Check in
                  </Button>
                )}
                {can("bookings.manage") && status === "Checked-in" && (
                  <>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void run(`/bookings/${row._id}/check-out`, {}, "Checked out.")}
                    >
                      Check out
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => (
                        setPending({ kind: "extend", booking: row }),
                        setExtensionQuoteId(""),
                        setCells([])
                      )}
                    >
                      Extend
                    </Button>
                  </>
                )}
                {can("bookings.manage") && ["Confirmed", "Checked-in"].includes(status) && (
                  <Button
                    variant="outline"
                    onClick={() => setPending({ kind: "cancel", booking: row })}
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() =>
                    void showAvailability(
                      row["unitId"],
                      text(row["checkIn"]),
                      text(row["checkOut"]),
                    )
                  }
                >
                  Availability
                </Button>
              </article>
            );
          })}
        </div>
      )}
      {cells.length > 0 && !pending && (
        <section className="framed-tool" aria-label="Availability">
          <h2>Availability</h2>
          {cells.map((c) => (
            <p key={c._id}>
              {text(c["day"])} · {text(c["state"])} · reserved {text(c["reservedCount"])}/
              {text(c["capacity"])}
            </p>
          ))}
        </section>
      )}
    </main>
  );
}
