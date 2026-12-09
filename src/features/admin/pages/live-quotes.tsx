import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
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
import {
  enquiryLabel,
  enquiryLoader,
  fetchEnquiry,
  useProperties,
} from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  Check,
  Details,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  LivePage,
  Loading,
  Table,
  PropertySelect,
  SearchSelect,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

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
  const [units, setUnits] = useState<Row[]>([]);
  const [editor, setEditor] = useState<Editor | null>(null);
  const properties = useProperties([
    ...units.map((u) => u["propertyId"]),
    ...(editor?.propertyId ? [editor.propertyId] : []),
  ]);
  // Label of the editor's enquiry when it is not among the searched options.
  const [enquiryName, setEnquiryName] = useState("");
  useEffect(() => {
    const id = editor?.enquiryId;
    if (!id) return setEnquiryName("");
    let current = true;
    void fetchEnquiry(id)
      .then((e) => current && setEnquiryName(enquiryLabel(e)))
      .catch(() => current && setEnquiryName(""));
    return () => {
      current = false;
    };
  }, [editor?.enquiryId]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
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
    void api<{ units: Row[] }>("/units")
      .then((r) => setUnits(r.units))
      .catch((e) => fail(e, "Unable to load quotation selectors."));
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
  const total = (q: Row) => inr(((q["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"]);
  const create = () => (setError(""), setEditor(blankEditor()), setNotice(""));

  return (
    <LivePage
      title="Quotations"
      description="Versioned offers priced from approved rate rules. Approved and shared versions are immutable."
      actions={
        can("quotes.create") && (
          <Button onClick={create}>
            <Plus /> Create quotation
          </Button>
        )
      }
    >
      <Feedback
        error={editor ? "" : error}
        notice={notice}
        onDismiss={() => (setError(""), setNotice(""))}
      />
      {loading ? (
        <Loading label="Loading quotations…" />
      ) : !rows.length ? (
        <EmptyState
          title="No quotations yet"
          description="Quotations are created from enquiries and priced from approved rates."
          action={
            can("quotes.create") && (
              <Button variant="outline" onClick={create}>
                <Plus /> Create quotation
              </Button>
            )
          }
        />
      ) : (
        <Table
          headers={["Quotation", "Property and unit", "Stay", "Total", "Expires", "Status", ""]}
        >
          {rows.map((row) => {
            const status = quoteStatus(row);
            return (
              <tr key={row._id}>
                <td>
                  <Cell
                    primary={text(row["seriesNumber"]) || "Quotation"}
                    secondary={`Version ${text(row["version"])} · qty ${text(row["quantity"])}`}
                  />
                </td>
                <td>{propertyName(row["unitId"])}</td>
                <td className="ops-nowrap">
                  <Cell
                    primary={`${text(row["checkIn"])} → ${text(row["checkOut"])}`}
                    secondary={`${nights(text(row["checkIn"]), text(row["checkOut"]))} nights`}
                  />
                </td>
                <td className="ops-num">{total(row)}</td>
                <td className="ops-nowrap">{istDisplay(row["expiresAt"])}</td>
                <td>
                  <Badge>{status}</Badge>
                </td>
                <Actions>
                  {status === "Draft" && can("quotes.create") && (
                    <Button size="sm" variant="outline" onClick={() => void open(row._id, "edit")}>
                      Edit
                    </Button>
                  )}
                  {status === "Draft" && can("quotes.approve") && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() => void act(`/quotes/${row._id}/approve`, "Quotation approved.")}
                    >
                      Approve
                    </Button>
                  )}
                  {status === "Approved" && can("quotes.share") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void act(`/quotes/${row._id}/share`, "Marked as shared.")}
                    >
                      Mark shared
                    </Button>
                  )}
                  {["Approved", "Shared"].includes(status) && can("quotes.create") && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void open(row._id, "revise")}
                    >
                      Revise
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void api<Row[]>(`/quotes/${row._id}/history`)
                        .then(setHistory)
                        .catch((e) => fail(e, "Unable to load history."))
                    }
                  >
                    History
                  </Button>
                </Actions>
              </tr>
            );
          })}
        </Table>
      )}

      <FormDialog
        open={history.length > 0}
        wide
        title="Quotation history"
        description="Every version is kept; revisions supersede earlier versions."
        onClose={() => setHistory([])}
      >
        <Table headers={["Version", "Status", "Total", "Supersedes"]}>
          {history.map((h) => (
            <tr key={h._id}>
              <td>v{text(h["version"])}</td>
              <td>
                <Badge>{quoteStatus(h)}</Badge>
              </td>
              <td className="ops-num">{total(h)}</td>
              <td>
                {h["previousQuoteId"]
                  ? `v${text(history.find((x) => x._id === text(h["previousQuoteId"]))?.["version"]) || "earlier"}`
                  : "—"}
              </td>
            </tr>
          ))}
        </Table>
      </FormDialog>

      <FormDialog
        open={editor !== null}
        wide
        title={
          editor?.mode === "create"
            ? "New quotation"
            : editor?.mode === "edit"
              ? "Edit draft quotation"
              : "Revise quotation"
        }
        description="Amounts are in paise. Load the approved pricing before saving."
        error={error}
        busy={busy}
        submitLabel={editor?.mode === "revise" ? "Create revision" : "Save quotation"}
        onClose={() => (setEditor(null), setError(""))}
        onSubmit={() => void save()}
      >
        {editor && (
          <>
            <h3>Stay</h3>
            <FormGrid columns={3}>
              <Field label="Enquiry">
                <SearchSelect
                  value={editor.enquiryId}
                  disabled={datesFixed}
                  onChange={(enquiryId) => set({ enquiryId })}
                  load={enquiryLoader}
                  selectedLabel={enquiryName}
                  placeholder="Select enquiry"
                  searchPlaceholder="Search kind, channel, stage or ID"
                  emptyText="No enquiries match."
                  label="Enquiry"
                />
              </Field>
              <Field label="Property">
                <PropertySelect
                  properties={properties}
                  value={editor.propertyId}
                  state="Published"
                  disabled={datesFixed}
                  onChange={(propertyId) => {
                    // The selector's search results are cached, so the chosen record is known.
                    const p = properties.find((x) => x._id === propertyId);
                    set({
                      propertyId,
                      propertyPublicId: text(p?.["publicId"]),
                      propertyName: text(p?.["name"]),
                      zone: text(p?.["zone"]),
                      unitId: "",
                      roomLabel: "",
                      appliedRates: [],
                      pricing: null,
                    });
                  }}
                />
              </Field>
              <Field label="Room or bed">
                <Choice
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
                    .filter(
                      (x) => !editor.propertyId || text(x["propertyId"]) === editor.propertyId,
                    )
                    .filter((x) => x["archived"] !== true)
                    .map((x) => (
                      <option key={x._id} value={x._id}>
                        {text(x["name"])} · {text(x["kind"])} · capacity {text(x["capacity"])}
                      </option>
                    ))}
                </Choice>
              </Field>
              <Field label="Check-in">
                <Input
                  type="date"
                  value={editor.checkIn}
                  disabled={datesFixed}
                  onChange={(e) =>
                    set({ checkIn: e.target.value, appliedRates: [], pricing: null })
                  }
                />
              </Field>
              <Field
                label="Check-out (exclusive)"
                hint={stayNights > 0 ? `${stayNights} nights` : "Choose ordered dates."}
              >
                <Input
                  type="date"
                  value={editor.checkOut}
                  disabled={datesFixed}
                  onChange={(e) =>
                    set({ checkOut: e.target.value, appliedRates: [], pricing: null })
                  }
                />
              </Field>
              <Field label="Quantity">
                <Input
                  type="number"
                  min={1}
                  value={editor.quantity}
                  disabled={datesFixed}
                  onChange={(e) =>
                    set({ quantity: e.target.value, appliedRates: [], pricing: null })
                  }
                />
              </Field>
            </FormGrid>
            <FormGrid columns={4}>
              <Field label="Guest alias">
                <Input value={editor.alias} onChange={(e) => set({ alias: e.target.value })} />
              </Field>
              <Field label="Guests">
                <Input
                  type="number"
                  min={1}
                  value={editor.guests}
                  onChange={(e) => set({ guests: e.target.value })}
                />
              </Field>
              <Field label="Room label">
                <Input
                  value={editor.roomLabel}
                  onChange={(e) => set({ roomLabel: e.target.value })}
                />
              </Field>
              <Field label="Expires (IST)">
                <Input
                  type="datetime-local"
                  value={editor.expiresAtIst}
                  onChange={(e) => set({ expiresAtIst: e.target.value })}
                />
              </Field>
            </FormGrid>

            <h3>Pricing</h3>
            <FormGrid columns={3}>
              <Field label="Pricing basis">
                <Choice
                  value={editor.basis}
                  onChange={(e) =>
                    set({ basis: e.target.value as Basis, appliedRates: [], pricing: null })
                  }
                >
                  <option>Nightly</option>
                  <option>Package</option>
                  {can("quotes.approve") && <option>Custom</option>}
                </Choice>
              </Field>
              <div className="ops-field-action">
                <Button type="button" variant="outline" onClick={() => void loadPricing()}>
                  Load approved pricing
                </Button>
              </div>
            </FormGrid>
            {editor.pricing && (
              <Details
                items={[
                  ["Approved rent", inr(editor.pricing.rentPaise)],
                  ["Rate-card deposit", inr(editor.pricing.depositPaise)],
                  ["Maximum discount", inr(editor.pricing.maxDiscountPaise)],
                ]}
              />
            )}
            {editor.appliedRates.length > 0 ? (
              <Table headers={["Applied rate", "From", "To", "Amount", "Source"]}>
                {editor.appliedRates.map((r) => (
                  <tr key={`${r.rateRuleId}-${r.from}`}>
                    <td>{r.kind}</td>
                    <td>{r.from}</td>
                    <td>{r.to}</td>
                    <td className="ops-num">
                      {inr(r.amountPaise)}
                      {r.packageNights ? ` (${r.packageNights}-night package)` : " / night"}
                    </td>
                    <td>{r.source}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <p className="ops-note">No applied rates loaded yet.</p>
            )}
            {editor.basis === "Custom" && (
              <FormGrid>
                <Check
                  label="I approve this custom stay price"
                  checked={editor.customApproved}
                  onChange={(customApproved) => set({ customApproved })}
                />
                <Field label="Custom pricing reason">
                  <Input
                    value={editor.customReason}
                    onChange={(e) => set({ customReason: e.target.value })}
                  />
                </Field>
              </FormGrid>
            )}

            <h3>Charge lines</h3>
            <p className="ops-note">
              The first line is the stay rent and must match the approved pricing (except Custom).
            </p>
            <div className="ops-lines">
              {editor.lines.map((line, i) => (
                <fieldset
                  key={`${line.lineId}-${i}`}
                  className="ops-line"
                  aria-label={`Charge line ${i + 1}`}
                >
                  <Field label="Description">
                    <Input
                      value={line.label}
                      onChange={(e) => setLine(i, { label: e.target.value })}
                    />
                  </Field>
                  <Field label="Quantity">
                    <Input
                      type="number"
                      min={1}
                      value={String(line.quantity)}
                      onChange={(e) => setLine(i, { quantity: Number(e.target.value) })}
                    />
                  </Field>
                  <Field label="Unit amount (paise)">
                    <Input
                      inputMode="numeric"
                      value={line.unitPaise}
                      onChange={(e) => setLine(i, { unitPaise: e.target.value })}
                    />
                  </Field>
                  <Field label="Tax (bps)">
                    <Input
                      type="number"
                      min={0}
                      max={10000}
                      value={String(line.taxBps)}
                      onChange={(e) => setLine(i, { taxBps: Number(e.target.value) })}
                    />
                  </Field>
                  <Check
                    label="Tax inclusive"
                    checked={line.taxInclusive}
                    onChange={(taxInclusive) => setLine(i, { taxInclusive })}
                  />
                  <div className="ops-field-action">
                    {i > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => set({ lines: editor.lines.filter((_, j) => j !== i) })}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                </fieldset>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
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
              <Plus /> Add charge line
            </Button>
            <FormGrid columns={3}>
              <Field label="Discount (paise)">
                <Input
                  inputMode="numeric"
                  value={editor.discountPaise}
                  onChange={(e) => set({ discountPaise: e.target.value })}
                />
              </Field>
              <Field label="Refundable deposit (paise)">
                <Input
                  inputMode="numeric"
                  value={editor.depositPaise}
                  onChange={(e) => set({ depositPaise: e.target.value })}
                />
              </Field>
              <Field label="Booking token (paise)">
                <Input
                  inputMode="numeric"
                  value={editor.tokenPaise}
                  onChange={(e) => set({ tokenPaise: e.target.value })}
                />
              </Field>
            </FormGrid>
            {totals && "error" in totals ? (
              <p className="ops-feedback error mt-3">{totals.error}</p>
            ) : (
              totals && (
                <div className="ops-totals" aria-label="Totals preview">
                  <span>
                    Net <strong>{inr(totals.net)}</strong>
                  </span>
                  <span>
                    Tax <strong>{inr(totals.tax)}</strong>
                  </span>
                  <span>
                    Charges <strong>{inr(totals.charges)}</strong>
                  </span>
                  <span className="grand">
                    Total <strong>{inr(totals.total)}</strong>
                  </span>
                  <span>
                    Balance <strong>{inr(totals.balance)}</strong>
                  </span>
                </div>
              )
            )}

            <h3>Terms</h3>
            <FormGrid>
              <Field label="Terms">
                <textarea value={editor.terms} onChange={(e) => set({ terms: e.target.value })} />
              </Field>
              <Field label="Cancellation terms">
                <textarea
                  value={editor.cancellationTerms}
                  onChange={(e) => set({ cancellationTerms: e.target.value })}
                />
              </Field>
              <Field label="Extension terms">
                <textarea
                  value={editor.extensionTerms}
                  onChange={(e) => set({ extensionTerms: e.target.value })}
                />
              </Field>
              <Field label="Payment instruction">
                <textarea
                  value={editor.paymentInstruction}
                  onChange={(e) => set({ paymentInstruction: e.target.value })}
                />
              </Field>
            </FormGrid>
          </>
        )}
      </FormDialog>
    </LivePage>
  );
}
