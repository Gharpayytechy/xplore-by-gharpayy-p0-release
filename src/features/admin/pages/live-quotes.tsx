import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import {
  type AppliedRate,
  type Basis,
  type Editor,
  type Pricing,
  buildQuoteSnapshot,
} from "@/features/admin/live/forms";
import {
  type OfferLine,
  type Row,
  addDays,
  businessToday,
  inr,
  istDisplay,
  istToUtc,
  nights,
  offerTotals,
  parsePaise,
  quoteStatus,
  text,
  usePermissions,
  utcToIst,
  validDay,
} from "@/features/admin/live/commercial";

const blankLine = (index: number): OfferLine => ({
  lineId: `line-${index + 1}`,
  label: "",
  quantity: 1,
  unitPaise: "0",
  taxBps: 0,
  taxInclusive: false,
});

const blankEditor = (): Editor => ({
  mode: "create",
  enquiryId: "",
  propertyId: "",
  unitId: "",
  checkIn: addDays(businessToday(), 1),
  checkOut: addDays(businessToday(), 8),
  quantity: "1",
  expiresAtIst: `${addDays(businessToday(), 2)}T18:00`,
  alias: "",
  propertyPublicId: "",
  propertyName: "",
  zone: "",
  roomLabel: "",
  guests: "1",
  basis: "Nightly",
  customApproved: false,
  customReason: "",
  lines: [{ ...blankLine(0), lineId: "rent", label: "Stay" }],
  discountPaise: "0",
  depositPaise: "0",
  tokenPaise: "0",
  terms: "",
  cancellationTerms: "",
  extensionTerms: "",
  paymentInstruction: "",
  appliedRates: [],
  pricing: null,
});

/** Loads a stored quote into the editor, preserving every snapshot line and applied rate. */
function fromQuote(q: Row, mode: Editor["mode"], units: Row[]): Editor {
  const s = (q["snapshot"] ?? {}) as Record<string, unknown>;
  const unit = units.find((u) => u._id === text(q["unitId"]));
  return {
    mode,
    id: q._id,
    enquiryId: text(q["enquiryId"]),
    propertyId: text(unit?.["propertyId"]),
    unitId: text(q["unitId"]),
    checkIn: text(q["checkIn"]),
    checkOut: text(q["checkOut"]),
    quantity: text(q["quantity"] ?? 1),
    expiresAtIst:
      mode === "revise" ? `${addDays(businessToday(), 2)}T18:00` : utcToIst(q["expiresAt"]),
    alias: text(s["alias"]),
    propertyPublicId: text(s["propertyPublicId"]),
    propertyName: text(s["propertyName"]),
    zone: text(s["zone"]),
    roomLabel: text(s["roomLabel"]),
    guests: text(s["guests"] ?? 1),
    basis: (text(s["basis"]) || "Nightly") as Basis,
    customApproved: s["customApproved"] === true,
    customReason: text(s["customReason"]),
    lines: ((s["lines"] as Record<string, unknown>[] | undefined) ?? []).map((l, i) => ({
      lineId: text(l["lineId"]) || `line-${i + 1}`,
      label: text(l["label"]),
      quantity: Number(l["quantity"] ?? 1),
      unitPaise: text(l["unitPaise"] ?? 0),
      taxBps: Number(l["taxBps"] ?? 0),
      taxInclusive: l["taxInclusive"] === true,
    })),
    discountPaise: text(s["discountPaise"] ?? 0),
    depositPaise: text(s["depositPaise"] ?? 0),
    tokenPaise: text(s["tokenPaise"] ?? 0),
    terms: text(s["terms"]),
    cancellationTerms: text(s["cancellationTerms"]),
    extensionTerms: text(s["extensionTerms"]),
    paymentInstruction: text(s["paymentInstruction"]),
    appliedRates: ((s["appliedRates"] as Record<string, unknown>[] | undefined) ?? []).map((r) => ({
      rateRuleId: text(r["rateRuleId"]),
      from: text(r["from"]),
      to: text(r["to"]),
      kind: text(r["kind"]),
      amountPaise: text(r["amountPaise"]),
      ...(r["packageNights"] !== undefined && { packageNights: Number(r["packageNights"]) }),
      source: text(r["source"]),
    })),
    pricing: null,
  };
}

export function LiveQuotesPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [enquiries, setEnquiries] = useState<Row[]>([]);
  const [properties, setProperties] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<Row[]>([]);
  const fail = (e: unknown, fallback: string) =>
    setError(e instanceof ApiError ? e.message : fallback);

  const load = useCallback(async () => {
    try {
      setRows(await api<Row[]>("/quotes"));
      setError("");
    } catch (e) {
      fail(e, "Unable to load quotations.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    void Promise.all([
      api<{ enquiries: Row[] }>("/staff/enquiries").then((r) => setEnquiries(r.enquiries)),
      api<{ properties: Row[] }>("/properties").then((r) => setProperties(r.properties)),
      api<{ units: Row[] }>("/units").then((r) => setUnits(r.units)),
    ]).catch((e) => fail(e, "Unable to load quotation selectors."));
  }, [load]);

  const set = (patch: Partial<Editor>) => setEditor((e) => (e ? { ...e, ...patch } : e));
  const setLine = (index: number, patch: Partial<OfferLine>) =>
    setEditor((e) =>
      e ? { ...e, lines: e.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) } : e,
    );

  const stayNights = editor ? nights(editor.checkIn, editor.checkOut) : 0;
  const totals = useMemo(() => {
    if (!editor) return null;
    const d = parsePaise(editor.discountPaise);
    const dep = parsePaise(editor.depositPaise);
    const tok = parsePaise(editor.tokenPaise);
    if (d === null || dep === null || tok === null)
      return { error: "Amounts must be whole paise." } as const;
    return offerTotals(editor.lines, d, dep, tok);
  }, [editor]);

  /** Fetches the server's authoritative rate selection and rent for the stay. */
  const loadPricing = async () => {
    if (!editor) return;
    if (!editor.unitId || !validDay(editor.checkIn) || stayNights < 1 || stayNights > 28)
      return setError("Select a unit and a stay of 1–28 nights first.");
    const qty = Number(editor.quantity);
    if (!Number.isInteger(qty) || qty < 1)
      return setError("Quantity must be a positive whole number.");
    try {
      const pricing = await api<Pricing>(
        `/rate-rules/calculate?unitId=${editor.unitId}&day=${editor.checkIn}&nights=${stayNights}&quantity=${qty}&basis=${editor.basis === "Package" ? "Package" : "Nightly"}`,
      );
      const rent: OfferLine = {
        ...(editor.lines[0] ?? blankLine(0)),
        lineId: editor.lines[0]?.lineId || "rent",
        label: editor.lines[0]?.label || `Stay (${stayNights} nights)`,
        quantity: 1,
        unitPaise:
          editor.basis === "Custom" ? (editor.lines[0]?.unitPaise ?? "0") : text(pricing.rentPaise),
      };
      set({
        pricing,
        appliedRates: pricing.appliedRates.map((r) => ({ ...r, amountPaise: text(r.amountPaise) })),
        lines: [rent, ...editor.lines.slice(1)],
      });
      setError("");
    } catch (e) {
      set({ pricing: null, appliedRates: [] });
      fail(e, "No approved pricing covers this stay.");
    }
  };

  const save = async () => {
    if (!editor || busy) return;
    const built = buildQuoteSnapshot(editor);
    if ("error" in built) return setError(built.error ?? "Invalid quotation.");
    const expiresAt = istToUtc(editor.expiresAtIst);
    if (!expiresAt || Date.parse(expiresAt) <= Date.now())
      return setError("Choose a future expiry date and time (IST).");
    setBusy(true);
    try {
      if (editor.mode === "create") {
        if (!editor.enquiryId || !editor.unitId) throw new Error("Select an enquiry and a unit.");
        await api("/quotes", "POST", {
          enquiryId: editor.enquiryId,
          unitId: editor.unitId,
          checkIn: editor.checkIn,
          checkOut: editor.checkOut,
          quantity: Number(editor.quantity),
          expiresAt,
          snapshot: built.snapshot,
        });
      } else if (editor.mode === "edit") {
        await api(`/quotes/${editor.id}`, "PATCH", { snapshot: built.snapshot, expiresAt });
      } else {
        await api(`/quotes/${editor.id}/revise`, "POST", { snapshot: built.snapshot, expiresAt });
      }
      setEditor(null);
      setNotice(
        editor.mode === "revise" ? "Revision created as a new draft version." : "Quotation saved.",
      );
      await load();
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.message
          : e instanceof Error
            ? e.message
            : "Unable to save quotation.",
      );
    } finally {
      setBusy(false);
    }
  };

  const act = async (path: string, message: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await api(path, "POST", {});
      setNotice(message);
      await load();
    } catch (e) {
      fail(e, "Action failed.");
    } finally {
      setBusy(false);
    }
  };
  const open = async (id: string, mode: Editor["mode"]) => {
    try {
      setEditor(fromQuote(await api<Row>(`/quotes/${id}`), mode, units));
      setError("");
    } catch (e) {
      fail(e, "Unable to load quotation.");
    }
  };
  const propertyName = (unitId: unknown) => {
    const unit = units.find((u) => u._id === text(unitId));
    const property = properties.find((p) => p._id === text(unit?.["propertyId"]));
    return `${text(property?.["name"]) || "Property"} · ${text(unit?.["name"]) || "Unit"}`;
  };
  const datesFixed = editor?.mode !== "create";

  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Quotations</h1>
      <p>
        Versioned offers priced from approved rate rules. Approved and shared versions are
        immutable.
      </p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {can("quotes.create") && !editor && (
        <Button onClick={() => (setEditor(blankEditor()), setNotice(""))}>Create quotation</Button>
      )}

      {editor && (
        <section className="framed-tool profile-form" aria-label="Quotation editor">
          <h2>
            {editor.mode === "create"
              ? "New quotation"
              : editor.mode === "edit"
                ? "Edit draft"
                : "Revise quotation"}
          </h2>
          <label className="field-label">
            Enquiry
            <select
              value={editor.enquiryId}
              disabled={datesFixed}
              onChange={(e) => {
                const enquiry = enquiries.find((x) => x._id === e.target.value);
                set({ enquiryId: e.target.value, alias: editor.alias || text(enquiry?.["alias"]) });
              }}
            >
              <option value="">Select enquiry</option>
              {enquiries.map((x) => (
                <option key={x._id} value={x._id}>
                  {text(x["alias"]) || x._id} · {text(x["stage"])}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Property
            <select
              value={editor.propertyId}
              disabled={datesFixed}
              onChange={(e) => {
                const p = properties.find((x) => x._id === e.target.value);
                set({
                  propertyId: e.target.value,
                  propertyPublicId: text(p?.["publicId"]),
                  propertyName: text(p?.["name"]),
                  zone: text(p?.["zone"]),
                  unitId: "",
                  roomLabel: "",
                  appliedRates: [],
                  pricing: null,
                });
              }}
            >
              <option value="">Select property</option>
              {properties.map((x) => (
                <option key={x._id} value={x._id}>
                  {text(x["name"]) || text(x["publicId"])}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Room or bed
            <select
              value={editor.unitId}
              disabled={datesFixed}
              onChange={(e) => {
                const u = units.find((x) => x._id === e.target.value);
                set({
                  unitId: e.target.value,
                  roomLabel: text(u?.["name"]),
                  appliedRates: [],
                  pricing: null,
                });
              }}
            >
              <option value="">Select unit</option>
              {units
                .filter((x) => !editor.propertyId || text(x["propertyId"]) === editor.propertyId)
                .filter((x) => x["archived"] !== true)
                .map((x) => (
                  <option key={x._id} value={x._id}>
                    {text(x["name"])} · {text(x["kind"])} · capacity {text(x["capacity"])}
                  </option>
                ))}
            </select>
          </label>
          <div className="hero-actions">
            <label className="field-label">
              Check-in
              <Input
                type="date"
                value={editor.checkIn}
                disabled={datesFixed}
                onChange={(e) => set({ checkIn: e.target.value, appliedRates: [], pricing: null })}
              />
            </label>
            <label className="field-label">
              Check-out (exclusive)
              <Input
                type="date"
                value={editor.checkOut}
                disabled={datesFixed}
                onChange={(e) => set({ checkOut: e.target.value, appliedRates: [], pricing: null })}
              />
            </label>
            <label className="field-label">
              Quantity
              <Input
                type="number"
                min={1}
                value={editor.quantity}
                disabled={datesFixed}
                onChange={(e) => set({ quantity: e.target.value, appliedRates: [], pricing: null })}
              />
            </label>
          </div>
          <p>{stayNights > 0 ? `${stayNights} nights` : "Choose ordered dates."}</p>
          <div className="hero-actions">
            <label className="field-label">
              Guest alias
              <Input value={editor.alias} onChange={(e) => set({ alias: e.target.value })} />
            </label>
            <label className="field-label">
              Guests
              <Input
                type="number"
                min={1}
                value={editor.guests}
                onChange={(e) => set({ guests: e.target.value })}
              />
            </label>
            <label className="field-label">
              Room label
              <Input
                value={editor.roomLabel}
                onChange={(e) => set({ roomLabel: e.target.value })}
              />
            </label>
            <label className="field-label">
              Expires (IST)
              <Input
                type="datetime-local"
                value={editor.expiresAtIst}
                onChange={(e) => set({ expiresAtIst: e.target.value })}
              />
            </label>
          </div>
          <p>
            {editor.propertyName || "No property"} · {editor.propertyPublicId || "—"} · zone{" "}
            {editor.zone || "—"}
          </p>

          <h3>Pricing</h3>
          <div className="hero-actions">
            <label className="field-label">
              Pricing basis
              <select
                value={editor.basis}
                onChange={(e) =>
                  set({ basis: e.target.value as Basis, appliedRates: [], pricing: null })
                }
              >
                <option>Nightly</option>
                <option>Package</option>
                {can("quotes.manage") && <option>Custom</option>}
              </select>
            </label>
            <Button variant="outline" onClick={() => void loadPricing()}>
              Load approved pricing
            </Button>
          </div>
          {editor.appliedRates.length > 0 ? (
            <ul aria-label="Applied rates">
              {editor.appliedRates.map((r) => (
                <li key={`${r.rateRuleId}-${r.from}`}>
                  {r.kind} · {r.from} → {r.to} · {inr(r.amountPaise)}
                  {r.packageNights ? ` (${r.packageNights}-night package)` : " per night"} ·{" "}
                  {r.source}
                </li>
              ))}
            </ul>
          ) : (
            <p>No applied rates loaded. Load the approved pricing before saving.</p>
          )}
          {editor.pricing && (
            <p>
              Approved rent {inr(editor.pricing.rentPaise)} · rate-card deposit{" "}
              {inr(editor.pricing.depositPaise)} · maximum discount{" "}
              {inr(editor.pricing.maxDiscountPaise)}
            </p>
          )}
          {editor.basis === "Custom" && (
            <>
              <label className="field-label">
                <input
                  type="checkbox"
                  checked={editor.customApproved}
                  onChange={(e) => set({ customApproved: e.target.checked })}
                />{" "}
                I approve this custom stay price
              </label>
              <label className="field-label">
                Custom pricing reason
                <Input
                  value={editor.customReason}
                  onChange={(e) => set({ customReason: e.target.value })}
                />
              </label>
            </>
          )}

          <h3>Charge lines</h3>
          <p>
            The first line is the stay rent and must match the approved pricing (except Custom).
          </p>
          {editor.lines.map((line, i) => (
            <fieldset
              key={`${line.lineId}-${i}`}
              className="hero-actions"
              aria-label={`Charge line ${i + 1}`}
            >
              <label className="field-label">
                Description
                <Input value={line.label} onChange={(e) => setLine(i, { label: e.target.value })} />
              </label>
              <label className="field-label">
                Quantity
                <Input
                  type="number"
                  min={1}
                  value={String(line.quantity)}
                  onChange={(e) => setLine(i, { quantity: Number(e.target.value) })}
                />
              </label>
              <label className="field-label">
                Unit amount (paise)
                <Input
                  inputMode="numeric"
                  value={line.unitPaise}
                  onChange={(e) => setLine(i, { unitPaise: e.target.value })}
                />
              </label>
              <label className="field-label">
                Tax (basis points)
                <Input
                  type="number"
                  min={0}
                  max={10000}
                  value={String(line.taxBps)}
                  onChange={(e) => setLine(i, { taxBps: Number(e.target.value) })}
                />
              </label>
              <label className="field-label">
                <input
                  type="checkbox"
                  checked={line.taxInclusive}
                  onChange={(e) => setLine(i, { taxInclusive: e.target.checked })}
                />{" "}
                Tax inclusive
              </label>
              {i > 0 && (
                <Button
                  variant="outline"
                  onClick={() => set({ lines: editor.lines.filter((_, j) => j !== i) })}
                >
                  Remove line
                </Button>
              )}
            </fieldset>
          ))}
          <Button
            variant="outline"
            onClick={() =>
              set({
                lines: [
                  ...editor.lines,
                  {
                    ...blankLine(editor.lines.length),
                    lineId: `line-${Date.now().toString(36)}`,
                  },
                ],
              })
            }
          >
            Add charge line
          </Button>
          <div className="hero-actions">
            <label className="field-label">
              Discount (paise)
              <Input
                inputMode="numeric"
                value={editor.discountPaise}
                onChange={(e) => set({ discountPaise: e.target.value })}
              />
            </label>
            <label className="field-label">
              Refundable deposit (paise)
              <Input
                inputMode="numeric"
                value={editor.depositPaise}
                onChange={(e) => set({ depositPaise: e.target.value })}
              />
            </label>
            <label className="field-label">
              Booking token (paise)
              <Input
                inputMode="numeric"
                value={editor.tokenPaise}
                onChange={(e) => set({ tokenPaise: e.target.value })}
              />
            </label>
          </div>
          {totals && "error" in totals ? (
            <p className="validation-error">{totals.error}</p>
          ) : (
            totals && (
              <p aria-label="Totals preview">
                Net {inr(totals.net)} · Tax {inr(totals.tax)} · Charges {inr(totals.charges)} ·
                Total {inr(totals.total)} · Balance {inr(totals.balance)}
              </p>
            )
          )}

          <h3>Terms</h3>
          <label className="field-label">
            Terms
            <textarea value={editor.terms} onChange={(e) => set({ terms: e.target.value })} />
          </label>
          <label className="field-label">
            Cancellation terms
            <textarea
              value={editor.cancellationTerms}
              onChange={(e) => set({ cancellationTerms: e.target.value })}
            />
          </label>
          <label className="field-label">
            Extension terms
            <textarea
              value={editor.extensionTerms}
              onChange={(e) => set({ extensionTerms: e.target.value })}
            />
          </label>
          <label className="field-label">
            Payment instruction
            <textarea
              value={editor.paymentInstruction}
              onChange={(e) => set({ paymentInstruction: e.target.value })}
            />
          </label>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void save()}>
              {editor.mode === "revise" ? "Create revision" : "Save quotation"}
            </Button>
            <Button variant="outline" onClick={() => setEditor(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {loading ? (
        <p role="status">Loading…</p>
      ) : !rows.length ? (
        <p>No quotations yet.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => {
            const status = quoteStatus(row);
            const s = (row["snapshot"] ?? {}) as Record<string, unknown>;
            return (
              <article key={row._id} className="ops-row-actions">
                <div>
                  <strong>
                    {text(row["seriesNumber"]) || row._id} · v{text(row["version"])}
                  </strong>
                  <small>
                    {status} · {propertyName(row["unitId"])} · {text(row["checkIn"])} →{" "}
                    {text(row["checkOut"])} · qty {text(row["quantity"])} · total{" "}
                    {inr(s["totalPaise"])} · expires {istDisplay(row["expiresAt"])}
                  </small>
                </div>
                {status === "Draft" && can("quotes.create") && (
                  <Button variant="outline" onClick={() => void open(row._id, "edit")}>
                    Edit draft
                  </Button>
                )}
                {status === "Draft" && can("quotes.manage") && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(`/quotes/${row._id}/approve`, "Quotation approved.")}
                  >
                    Approve
                  </Button>
                )}
                {status === "Approved" && can("quotes.manage") && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(`/quotes/${row._id}/share`, "Marked as shared.")}
                  >
                    Mark shared
                  </Button>
                )}
                {["Approved", "Shared"].includes(status) && can("quotes.create") && (
                  <Button variant="outline" onClick={() => void open(row._id, "revise")}>
                    Revise
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() =>
                    void api<Row[]>(`/quotes/${row._id}/history`)
                      .then(setHistory)
                      .catch((e) => fail(e, "Unable to load history."))
                  }
                >
                  History
                </Button>
              </article>
            );
          })}
        </div>
      )}
      {history.length > 0 && (
        <section className="framed-tool" aria-label="Quotation history">
          <h2>Quotation history</h2>
          {history.map((h) => (
            <p key={h._id}>
              v{text(h["version"])} · {quoteStatus(h)} · total{" "}
              {inr(((h["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"])}
              {h["previousQuoteId"] ? ` · supersedes ${text(h["previousQuoteId"])}` : ""}
            </p>
          ))}
          <Button variant="outline" onClick={() => setHistory([])}>
            Close history
          </Button>
        </section>
      )}
    </main>
  );
}
