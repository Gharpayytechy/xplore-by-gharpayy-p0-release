import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import { type Issuer, issuerPayload, matchingBookings } from "@/features/admin/live/forms";
import {
  type PaymentForm,
  type PaymentKind,
  type Row,
  businessToday,
  eligibleQuote,
  inr,
  newReferenceKey,
  paymentPayload,
  text,
  usePermissions,
  validDay,
} from "@/features/admin/live/commercial";

interface DocumentForm {
  mode: "create" | "edit";
  id?: string;
  kind: "Invoice" | "Pro forma";
  quoteId: string;
  bookingId: string;
  documentDate: string;
  dueDate: string;
  issuer: Issuer;
}
interface Detail {
  invoice: Row;
  payments: Row[];
  refundSources: Array<Record<string, unknown> & { paymentId: string }>;
  balances: Record<string, unknown>;
}

const blankIssuer: Issuer = { entity: "", gstin: "", address: "", verified: false };

const blankPayment = (invoiceId = "", kind: PaymentKind = "Collection"): PaymentForm => ({
  invoiceId,
  kind,
  businessDate: businessToday(),
  chargePaise: "0",
  depositPaise: "0",
  method: "Bank record",
  reference: "",
  reason: "",
  originalPaymentId: "",
  referenceKey: newReferenceKey(),
});

export function LiveInvoicesPage() {
  const can = usePermissions();
  const manage = can("finance.manage");
  const [rows, setRows] = useState<Row[]>([]);
  const [quotes, setQuotes] = useState<Row[]>([]);
  const [bookings, setBookings] = useState<Row[]>([]);
  const [ledger, setLedger] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<DocumentForm | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [voiding, setVoiding] = useState<Row | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [payment, setPayment] = useState<PaymentForm | null>(null);
  const [paymentDetail, setPaymentDetail] = useState<Detail | null>(null);
  const fail = (e: unknown, fallback: string) =>
    setError(e instanceof ApiError ? e.message : fallback);

  const load = useCallback(async () => {
    try {
      const [invoices, payments] = await Promise.all([
        api<Row[]>("/invoices"),
        api<Row[]>("/payments"),
      ]);
      setRows(invoices);
      setLedger(payments);
      setError("");
    } catch (e) {
      fail(e, "Unable to load invoices.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
    void Promise.all([
      api<Row[]>("/quotes").then(setQuotes),
      api<Row[]>("/bookings").then(setBookings),
    ]).catch(() => undefined);
  }, [load]);

  const openDetail = async (id: string) => {
    try {
      setDetail(await api<Detail>(`/invoices/${id}`));
    } catch (e) {
      fail(e, "Unable to load invoice details.");
    }
  };
  const refreshAfter = async (invoiceId?: string) => {
    await load();
    if (invoiceId && detail?.invoice._id === invoiceId) await openDetail(invoiceId);
  };

  const startCreate = async () => {
    setNotice("");
    let issuer = blankIssuer;
    if (can("settings.view")) {
      try {
        const settings = await api<Record<string, unknown> | null>("/settings");
        const configured = (settings?.["finance"] as Record<string, unknown> | undefined)?.[
          "issuer"
        ] as Record<string, unknown> | undefined;
        if (configured)
          issuer = {
            entity: text(configured["entity"]),
            gstin: text(configured["gstin"]),
            address: text(configured["address"]),
            verified:
              configured["verified"] === true &&
              Boolean(configured["gstin"] && configured["address"]),
          };
      } catch {
        /* settings are optional defaults */
      }
    }
    setDoc({
      mode: "create",
      kind: "Invoice",
      quoteId: "",
      bookingId: "",
      documentDate: businessToday(),
      dueDate: businessToday(),
      issuer,
    });
  };
  const startEdit = async (id: string) => {
    try {
      const d = await api<Detail>(`/invoices/${id}`);
      const i = (d.invoice["issuer"] ?? {}) as Record<string, unknown>;
      setDoc({
        mode: "edit",
        id,
        kind: text(d.invoice["kind"]) as DocumentForm["kind"],
        quoteId: text(d.invoice["quoteId"]),
        bookingId: text(d.invoice["bookingId"]),
        documentDate: text(d.invoice["documentDate"]),
        dueDate: text(d.invoice["dueDate"]),
        issuer: {
          entity: text(i["entity"]),
          gstin: text(i["gstin"]),
          address: text(i["address"]),
          verified: i["verified"] === true,
        },
      });
    } catch (e) {
      fail(e, "Unable to load draft.");
    }
  };

  const saveDoc = async () => {
    if (!doc || busy) return;
    if (!validDay(doc.documentDate) || !validDay(doc.dueDate))
      return setError("Enter valid document and due dates.");
    if (doc.dueDate < doc.documentDate)
      return setError("The due date cannot precede the document date.");
    const issuer = issuerPayload(doc.issuer);
    if ("error" in issuer) return setError(issuer.error ?? "Invalid issuer.");
    if (doc.mode === "create") {
      if (!doc.quoteId) return setError("Select an approved quotation.");
      if (doc.kind === "Invoice" && !doc.bookingId)
        return setError("An invoice needs its confirmed reservation.");
    }
    setBusy(true);
    try {
      if (doc.mode === "create")
        await api("/invoices", "POST", {
          quoteId: doc.quoteId,
          ...(doc.bookingId && { bookingId: doc.bookingId }),
          kind: doc.kind,
          documentDate: doc.documentDate,
          dueDate: doc.dueDate,
          issuer: issuer.issuer,
        });
      else
        await api(`/invoices/${doc.id}`, "PATCH", {
          documentDate: doc.documentDate,
          dueDate: doc.dueDate,
          issuer: issuer.issuer,
        });
      setDoc(null);
      setNotice(doc.mode === "create" ? "Draft document created." : "Draft updated.");
      await refreshAfter(doc.id);
    } catch (e) {
      fail(e, "Unable to save the document.");
    } finally {
      setBusy(false);
    }
  };

  const post = async (path: string, body: object, message: string, invoiceId?: string) => {
    if (busy) return false;
    setBusy(true);
    try {
      await api(path, "POST", body);
      setNotice(message);
      setError("");
      await refreshAfter(invoiceId);
      return true;
    } catch (e) {
      fail(e, "Action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const openPayment = async (invoiceId = "", kind: PaymentKind = "Collection") => {
    setPayment(blankPayment(invoiceId, kind));
    setPaymentDetail(null);
    if (invoiceId) await selectPaymentInvoice(invoiceId);
  };
  const selectPaymentInvoice = async (invoiceId: string) => {
    setPayment((p) => (p ? { ...p, invoiceId, originalPaymentId: "" } : p));
    setPaymentDetail(null);
    if (!invoiceId) return;
    try {
      setPaymentDetail(await api<Detail>(`/invoices/${invoiceId}`));
    } catch (e) {
      fail(e, "Unable to load invoice balances.");
    }
  };
  const submitPayment = async () => {
    if (!payment || busy) return;
    const built = paymentPayload(payment);
    if ("error" in built) return setError(built.error ?? "Invalid payment.");
    setBusy(true);
    try {
      // The reference key is kept across retries of this same operation, so a retried
      // submission returns the original entry instead of recording a duplicate.
      await api("/payments", "POST", built.payload);
      setNotice(`${payment.kind} recorded.`);
      setError("");
      const invoiceId = payment.invoiceId;
      setPayment(null);
      setPaymentDetail(null);
      await refreshAfter(invoiceId);
    } catch (e) {
      fail(e, "The ledger entry was rejected. Check limits and try again.");
    } finally {
      setBusy(false);
    }
  };

  const eligibleQuotes = quotes.filter((q) => eligibleQuote(q));
  const selectedQuote = quotes.find((q) => q._id === doc?.quoteId);
  const bookingOptions = matchingBookings(selectedQuote, bookings);
  const payable = rows.filter(
    (r) => text(r["status"]) === "Issued" && text(r["kind"]) === "Invoice",
  );
  const sources = paymentDetail?.refundSources ?? [];
  const source = sources.find((s) => s.paymentId === payment?.originalPaymentId);
  const quoteLabel = (id: unknown) => {
    const q = quotes.find((x) => x._id === text(id));
    return q ? `${text(q["seriesNumber"])} v${text(q["version"])}` : text(id);
  };

  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Invoices &amp; collections</h1>
      <p>
        Documents take their amounts from approved quotations. Issued documents are immutable; the
        ledger is append-only.
      </p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {manage && (
        <div className="hero-actions">
          <Button onClick={() => void startCreate()}>Create document</Button>
          <Button variant="outline" onClick={() => void openPayment()}>
            Record collection, refund or credit
          </Button>
        </div>
      )}

      {doc && (
        <section className="framed-tool profile-form" aria-label="Invoice document">
          <h2>{doc.mode === "create" ? "New document" : "Edit draft"}</h2>
          {doc.mode === "create" ? (
            <>
              <label className="field-label">
                Document kind
                <select
                  value={doc.kind}
                  onChange={(e) =>
                    setDoc({ ...doc, kind: e.target.value as DocumentForm["kind"], bookingId: "" })
                  }
                >
                  <option>Invoice</option>
                  <option>Pro forma</option>
                </select>
              </label>
              <label className="field-label">
                Approved quotation
                <select
                  value={doc.quoteId}
                  onChange={(e) => setDoc({ ...doc, quoteId: e.target.value, bookingId: "" })}
                >
                  <option value="">Select quotation</option>
                  {eligibleQuotes.map((q) => (
                    <option key={q._id} value={q._id}>
                      {text(q["seriesNumber"])} v{text(q["version"])} · {text(q["checkIn"])} →{" "}
                      {text(q["checkOut"])} ·{" "}
                      {inr(((q["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Reservation {doc.kind === "Invoice" ? "(required)" : "(optional)"}
                <select
                  value={doc.bookingId}
                  onChange={(e) => setDoc({ ...doc, bookingId: e.target.value })}
                >
                  <option value="">
                    {doc.kind === "Invoice" ? "Select reservation" : "No reservation"}
                  </option>
                  {bookingOptions.map((b) => (
                    <option key={b._id} value={b._id}>
                      {text(b["status"])} · {text(b["checkIn"])} → {text(b["checkOut"])}
                    </option>
                  ))}
                </select>
              </label>
              {doc.quoteId && doc.kind === "Invoice" && !bookingOptions.length && (
                <p>No confirmed reservation matches this quotation yet.</p>
              )}
            </>
          ) : (
            <p>
              {doc.kind} for {quoteLabel(doc.quoteId)} · amounts are fixed by the quotation
            </p>
          )}
          <div className="hero-actions">
            <label className="field-label">
              Document date
              <Input
                type="date"
                value={doc.documentDate}
                onChange={(e) => setDoc({ ...doc, documentDate: e.target.value })}
              />
            </label>
            <label className="field-label">
              Due date
              <Input
                type="date"
                value={doc.dueDate}
                onChange={(e) => setDoc({ ...doc, dueDate: e.target.value })}
              />
            </label>
          </div>
          <fieldset aria-label="Issuer">
            <legend>Issuer</legend>
            <label className="field-label">
              Entity
              <Input
                value={doc.issuer.entity}
                onChange={(e) =>
                  setDoc({ ...doc, issuer: { ...doc.issuer, entity: e.target.value } })
                }
              />
            </label>
            <label className="field-label">
              GSTIN (enter only an approved registration)
              <Input
                value={doc.issuer.gstin}
                onChange={(e) =>
                  setDoc({ ...doc, issuer: { ...doc.issuer, gstin: e.target.value } })
                }
              />
            </label>
            <label className="field-label">
              Address
              <textarea
                value={doc.issuer.address}
                onChange={(e) =>
                  setDoc({ ...doc, issuer: { ...doc.issuer, address: e.target.value } })
                }
              />
            </label>
            <label className="field-label">
              <input
                type="checkbox"
                checked={doc.issuer.verified}
                onChange={(e) =>
                  setDoc({ ...doc, issuer: { ...doc.issuer, verified: e.target.checked } })
                }
              />{" "}
              Issuer details verified
            </label>
          </fieldset>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void saveDoc()}>
              Save draft
            </Button>
            <Button variant="outline" onClick={() => setDoc(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      {voiding && (
        <section className="framed-tool profile-form" aria-label="Void document">
          <h2>Void {text(voiding["number"])}</h2>
          <p>
            Collected charges must be refunded or credited and held deposits returned first. The
            number is preserved.
          </p>
          <label className="field-label">
            Void reason
            <Input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} required />
          </label>
          <div className="hero-actions">
            <Button
              disabled={busy || !voidReason.trim()}
              onClick={() =>
                void post(
                  `/invoices/${voiding._id}/void`,
                  { reason: voidReason.trim() },
                  "Document voided.",
                  voiding._id,
                ).then((ok) => ok && (setVoiding(null), setVoidReason("")))
              }
            >
              Void document
            </Button>
            <Button variant="outline" onClick={() => (setVoiding(null), setVoidReason(""))}>
              Close
            </Button>
          </div>
        </section>
      )}

      {payment && (
        <section className="framed-tool profile-form" aria-label="Ledger entry">
          <h2>Record {payment.kind.toLowerCase()}</h2>
          <label className="field-label">
            Issued invoice
            <select
              value={payment.invoiceId}
              onChange={(e) => void selectPaymentInvoice(e.target.value)}
            >
              <option value="">Select invoice</option>
              {payable.map((r) => (
                <option key={r._id} value={r._id}>
                  {text(r["number"])} ·{" "}
                  {inr(((r["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"])}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Entry kind
            <select
              value={payment.kind}
              onChange={(e) =>
                setPayment({
                  ...payment,
                  kind: e.target.value as PaymentKind,
                  originalPaymentId: "",
                  depositPaise: "0",
                  // A different operation gets a fresh idempotency key.
                  referenceKey: newReferenceKey(),
                })
              }
            >
              <option>Collection</option>
              <option>Refund</option>
              <option>Credit</option>
            </select>
          </label>
          {paymentDetail && (
            <p aria-label="Invoice balances">
              Charge balance {inr(paymentDetail.balances["chargeBalancePaise"])} · deposit due{" "}
              {inr(paymentDetail.balances["depositBalancePaise"])} · held deposit{" "}
              {inr(paymentDetail.balances["heldDepositPaise"])} · refundable charges{" "}
              {inr(paymentDetail.balances["refundableChargePaise"])} · creditable{" "}
              {inr(paymentDetail.balances["adjustedChargesPaise"])}
            </p>
          )}
          {payment.kind === "Refund" && (
            <label className="field-label">
              Original collection
              <select
                value={payment.originalPaymentId}
                onChange={(e) => setPayment({ ...payment, originalPaymentId: e.target.value })}
              >
                <option value="">Select the collection being refunded</option>
                {sources.map((s) => (
                  <option key={s.paymentId} value={s.paymentId}>
                    {text(s["number"])} · {text(s["businessDate"])} · {text(s["reference"])} ·
                    refundable charge {inr(s["refundableChargePaise"])} · refundable deposit{" "}
                    {inr(s["refundableDepositPaise"])}
                  </option>
                ))}
              </select>
            </label>
          )}
          {source && (
            <p>
              Source {text(source["number"])}: charge {inr(source["chargePaise"])}, deposit{" "}
              {inr(source["depositPaise"])}
            </p>
          )}
          <label className="field-label">
            Business date
            <Input
              type="date"
              max={businessToday()}
              value={payment.businessDate}
              onChange={(e) => setPayment({ ...payment, businessDate: e.target.value })}
            />
          </label>
          <label className="field-label">
            {payment.kind === "Credit" ? "Credit amount (paise)" : "Charge amount (paise)"}
            <Input
              inputMode="numeric"
              value={payment.chargePaise}
              onChange={(e) => setPayment({ ...payment, chargePaise: e.target.value })}
            />
          </label>
          {payment.kind !== "Credit" && (
            <label className="field-label">
              {payment.kind === "Refund" ? "Deposit returned (paise)" : "Deposit collected (paise)"}
              <Input
                inputMode="numeric"
                value={payment.depositPaise}
                onChange={(e) => setPayment({ ...payment, depositPaise: e.target.value })}
              />
            </label>
          )}
          {payment.kind !== "Credit" && (
            <>
              <label className="field-label">
                Method
                <select
                  value={payment.method}
                  onChange={(e) => setPayment({ ...payment, method: e.target.value })}
                >
                  <option>Bank record</option>
                  <option>Cash record</option>
                  <option>Other record</option>
                </select>
              </label>
              <label className="field-label">
                Payment reference
                <Input
                  value={payment.reference}
                  onChange={(e) => setPayment({ ...payment, reference: e.target.value })}
                />
              </label>
            </>
          )}
          <label className="field-label">
            Reason {payment.kind === "Collection" ? "(optional)" : "(required)"}
            <Input
              value={payment.reason}
              onChange={(e) => setPayment({ ...payment, reason: e.target.value })}
            />
          </label>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void submitPayment()}>
              {busy ? "Recording…" : `Record ${payment.kind.toLowerCase()}`}
            </Button>
            <Button variant="outline" onClick={() => (setPayment(null), setPaymentDetail(null))}>
              Close
            </Button>
          </div>
        </section>
      )}

      {detail && (
        <section className="framed-tool" aria-label="Invoice details">
          <h2>
            {text(detail.invoice["number"]) || "Draft"} · {text(detail.invoice["kind"])} ·{" "}
            {text(detail.invoice["status"])}
          </h2>
          <InvoiceDetail detail={detail} quoteLabel={quoteLabel} />
          <Button variant="outline" onClick={() => setDetail(null)}>
            Close details
          </Button>
        </section>
      )}

      {loading ? (
        <p role="status">Loading…</p>
      ) : !rows.length ? (
        <p>No invoice documents yet.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => {
            const status = text(row["status"]);
            const total = ((row["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"];
            return (
              <article key={row._id} className="ops-row-actions">
                <div>
                  <strong>
                    {text(row["number"]) || "Draft"} · {text(row["kind"])}
                  </strong>
                  <small>
                    {status} · {text(row["documentDate"])} due {text(row["dueDate"])} ·{" "}
                    {quoteLabel(row["quoteId"])} · {inr(total)}
                  </small>
                </div>
                <Button variant="outline" onClick={() => void openDetail(row._id)}>
                  Details
                </Button>
                {manage && status === "Draft" && (
                  <>
                    <Button variant="outline" onClick={() => void startEdit(row._id)}>
                      Edit draft
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        void post(`/invoices/${row._id}/issue`, {}, "Document issued.", row._id)
                      }
                    >
                      Issue
                    </Button>
                  </>
                )}
                {manage && status === "Issued" && text(row["kind"]) === "Invoice" && (
                  <Button variant="outline" onClick={() => void openPayment(row._id)}>
                    Record entry
                  </Button>
                )}
                {manage && status === "Issued" && (
                  <Button variant="outline" onClick={() => setVoiding(row)}>
                    Void
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      )}

      <section className="framed-tool" aria-label="Payment history">
        <h2>Ledger history</h2>
        {!ledger.length && <p>No ledger entries yet.</p>}
        {ledger.map((p) => (
          <article key={p._id} className="ops-row-actions">
            <span>
              {text(p["number"])} · {text(p["kind"])} · {text(p["businessDate"])} · charge{" "}
              {inr(p["chargePaise"])} · deposit {inr(p["depositPaise"])}
            </span>
            <small>
              {text(p["method"])} {text(p["reference"])}{" "}
              {p["reason"] ? `· ${text(p["reason"])}` : ""}
            </small>
          </article>
        ))}
      </section>
    </main>
  );
}

function InvoiceDetail({
  detail,
  quoteLabel,
}: {
  detail: Detail;
  quoteLabel: (id: unknown) => string;
}) {
  const i = detail.invoice;
  const s = (i["snapshot"] ?? {}) as Record<string, unknown>;
  const issuer = (i["issuer"] ?? {}) as Record<string, unknown>;
  const b = detail.balances;
  const lines = (s["lines"] as Record<string, unknown>[] | undefined) ?? [];
  return (
    <>
      <dl>
        <dt>Quotation</dt>
        <dd>{quoteLabel(i["quoteId"])}</dd>
        <dt>Reservation</dt>
        <dd>{text(i["bookingId"]) || "—"}</dd>
        <dt>Document / due date</dt>
        <dd>
          {text(i["documentDate"])} / {text(i["dueDate"])}
        </dd>
        <dt>Issuer</dt>
        <dd>
          {text(issuer["entity"])} {issuer["gstin"] ? `· GSTIN ${text(issuer["gstin"])}` : ""}{" "}
          {issuer["address"] ? `· ${text(issuer["address"])}` : ""} ·{" "}
          {issuer["verified"] ? "verified" : "unverified"}
        </dd>
        {i["voidReason"] ? (
          <>
            <dt>Void reason</dt>
            <dd>{text(i["voidReason"])}</dd>
          </>
        ) : null}
        <dt>Guest / property</dt>
        <dd>
          {text(s["alias"])} · {text(s["propertyName"])} · {text(s["roomLabel"])}
        </dd>
      </dl>
      <h3>Charges</h3>
      {lines.map((l, index) => (
        <p key={`${text(l["lineId"])}-${index}`}>
          {text(l["label"])} · {text(l["quantity"])} × {inr(l["unitPaise"])} · tax{" "}
          {text(l["taxBps"])} bps
          {l["taxInclusive"] ? " inclusive" : ""}
        </p>
      ))}
      <p>
        Discount {inr(b["discountPaise"])} · Tax {inr(b["taxPaise"])} · Charges{" "}
        {inr(b["chargesPaise"])} · Deposit {inr(b["depositPaise"])} · Total {inr(b["totalPaise"])}
      </p>
      <h3>Balances</h3>
      <p>
        Collected charges {inr(b["collectedChargePaise"])} · Refunded charges{" "}
        {inr(b["refundedChargePaise"])} · Credits {inr(b["creditedPaise"])} · Charge balance{" "}
        {inr(b["chargeBalancePaise"])}
      </p>
      <p>
        Deposit collected {inr(b["collectedDepositPaise"])} · returned{" "}
        {inr(b["returnedDepositPaise"])} · held {inr(b["heldDepositPaise"])} · deposit due{" "}
        {inr(b["depositBalancePaise"])} · Outstanding {inr(b["outstandingPaise"])}
      </p>
      <h3>Payment history</h3>
      {!detail.payments.length && <p>No ledger entries.</p>}
      {detail.payments.map((p) => (
        <p key={p._id}>
          {text(p["number"])} · {text(p["kind"])} · {text(p["businessDate"])} · charge{" "}
          {inr(p["chargePaise"])} · deposit {inr(p["depositPaise"])}{" "}
          {p["reason"] ? `· ${text(p["reason"])}` : ""}
        </p>
      ))}
    </>
  );
}
