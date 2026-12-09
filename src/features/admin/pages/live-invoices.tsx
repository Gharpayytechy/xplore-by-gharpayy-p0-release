import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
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
  Section,
  Table,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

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
  // Staff draft documents and record collections; issuing, voiding, refunds and credits are
  // Super Admin only. The server enforces the same split.
  const draft = can("finance.draft");
  const collect = can("finance.collect");
  const issue = can("finance.issue");
  const adjust = can("finance.adjust");
  const manage = draft || collect;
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

  const dialogOpen = Boolean(doc || voiding || payment);
  const closeAll = () => (setError(""), setDoc(null), setVoiding(null), setVoidReason(""));
  const total = (r: Row) => inr(((r["snapshot"] ?? {}) as Record<string, unknown>)["totalPaise"]);

  return (
    <LivePage
      title="Invoices & collections"
      description="Documents take their amounts from approved quotations. Issued documents are immutable; the ledger is append-only."
      actions={
        manage && (
          <>
            {collect && (
              <Button variant="outline" onClick={() => (setError(""), void openPayment())}>
                Record ledger entry
              </Button>
            )}
            {draft && (
              <Button onClick={() => (setError(""), void startCreate())}>
                <Plus /> Create document
              </Button>
            )}
          </>
        )
      }
    >
      <Feedback
        error={dialogOpen ? "" : error}
        notice={notice}
        onDismiss={() => (setError(""), setNotice(""))}
      />
      {loading ? (
        <Loading label="Loading documents…" />
      ) : !rows.length ? (
        <EmptyState
          title="No invoice documents yet"
          description="Create a pro forma or invoice from an approved quotation."
        />
      ) : (
        <Table headers={["Document", "Quotation", "Dates", "Total", "Status", ""]}>
          {rows.map((row) => {
            const status = text(row["status"]);
            return (
              <tr key={row._id}>
                <td>
                  <Cell primary={text(row["number"]) || "Draft"} secondary={text(row["kind"])} />
                </td>
                <td>{quoteLabel(row["quoteId"])}</td>
                <td className="ops-nowrap">
                  <Cell
                    primary={text(row["documentDate"])}
                    secondary={`Due ${text(row["dueDate"])}`}
                  />
                </td>
                <td className="ops-num">{total(row)}</td>
                <td>
                  <Badge>{status}</Badge>
                </td>
                <Actions>
                  <Button size="sm" variant="outline" onClick={() => void openDetail(row._id)}>
                    Details
                  </Button>
                  {draft && status === "Draft" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => (setError(""), void startEdit(row._id))}
                    >
                      Edit
                    </Button>
                  )}
                  {issue && status === "Draft" && (
                    <>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void post(`/invoices/${row._id}/issue`, {}, "Document issued.", row._id)
                        }
                      >
                        Issue
                      </Button>
                    </>
                  )}
                  {collect && status === "Issued" && text(row["kind"]) === "Invoice" && (
                    <Button size="sm" onClick={() => (setError(""), void openPayment(row._id))}>
                      Record entry
                    </Button>
                  )}
                  {issue && status === "Issued" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => (setError(""), setVoiding(row))}
                    >
                      Void
                    </Button>
                  )}
                </Actions>
              </tr>
            );
          })}
        </Table>
      )}

      <Section title="Ledger history" description="Collections, refunds and credits, newest first.">
        {!ledger.length ? (
          <EmptyState
            title="No ledger entries yet"
            description="Entries appear once collections, refunds or credits are recorded against issued invoices."
          />
        ) : (
          <Table headers={["Entry", "Date", "Charge", "Deposit", "Method", "Reference / reason"]}>
            {ledger.map((p) => (
              <tr key={p._id}>
                <td>
                  <Cell primary={text(p["number"])} secondary={<Badge>{text(p["kind"])}</Badge>} />
                </td>
                <td className="ops-nowrap">{text(p["businessDate"])}</td>
                <td className="ops-num">{inr(p["chargePaise"])}</td>
                <td className="ops-num">{inr(p["depositPaise"])}</td>
                <td>{text(p["method"]) || "—"}</td>
                <td>
                  <Cell primary={text(p["reference"]) || "—"} secondary={text(p["reason"])} />
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      <FormDialog
        open={doc !== null}
        wide
        title={doc?.mode === "create" ? "New document" : "Edit draft document"}
        description="Amounts are fixed by the quotation. Only enter an approved GSTIN."
        error={error}
        busy={busy}
        submitLabel="Save draft"
        onClose={closeAll}
        onSubmit={() => void saveDoc()}
      >
        {doc && (
          <>
            <h3>Document</h3>
            {doc.mode === "create" ? (
              <FormGrid columns={3}>
                <Field label="Document kind">
                  <Choice
                    value={doc.kind}
                    onChange={(e) =>
                      setDoc({
                        ...doc,
                        kind: e.target.value as DocumentForm["kind"],
                        bookingId: "",
                      })
                    }
                  >
                    <option>Invoice</option>
                    <option>Pro forma</option>
                  </Choice>
                </Field>
                <Field label="Approved quotation">
                  <Choice
                    value={doc.quoteId}
                    onChange={(e) => setDoc({ ...doc, quoteId: e.target.value, bookingId: "" })}
                  >
                    <option value="">Select quotation</option>
                    {eligibleQuotes.map((q) => (
                      <option key={q._id} value={q._id}>
                        {text(q["seriesNumber"])} v{text(q["version"])} · {text(q["checkIn"])} →{" "}
                        {text(q["checkOut"])} · {total(q)}
                      </option>
                    ))}
                  </Choice>
                </Field>
                <Field
                  label={`Reservation ${doc.kind === "Invoice" ? "(required)" : "(optional)"}`}
                  hint={
                    doc.quoteId && doc.kind === "Invoice" && !bookingOptions.length
                      ? "No confirmed reservation matches this quotation yet."
                      : undefined
                  }
                >
                  <Choice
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
                  </Choice>
                </Field>
              </FormGrid>
            ) : (
              <p className="ops-note">
                {doc.kind} for {quoteLabel(doc.quoteId)}. Amounts are fixed by the quotation.
              </p>
            )}
            <FormGrid>
              <Field label="Document date">
                <Input
                  type="date"
                  value={doc.documentDate}
                  onChange={(e) => setDoc({ ...doc, documentDate: e.target.value })}
                />
              </Field>
              <Field label="Due date">
                <Input
                  type="date"
                  value={doc.dueDate}
                  onChange={(e) => setDoc({ ...doc, dueDate: e.target.value })}
                />
              </Field>
            </FormGrid>
            <h3>Issuer</h3>
            <FormGrid>
              <Field label="Entity">
                <Input
                  value={doc.issuer.entity}
                  onChange={(e) =>
                    setDoc({ ...doc, issuer: { ...doc.issuer, entity: e.target.value } })
                  }
                />
              </Field>
              <Field label="GSTIN" hint="Enter only an approved registration.">
                <Input
                  value={doc.issuer.gstin}
                  onChange={(e) =>
                    setDoc({ ...doc, issuer: { ...doc.issuer, gstin: e.target.value } })
                  }
                />
              </Field>
              <Field label="Address" wide>
                <textarea
                  value={doc.issuer.address}
                  onChange={(e) =>
                    setDoc({ ...doc, issuer: { ...doc.issuer, address: e.target.value } })
                  }
                />
              </Field>
              <Check
                label="Issuer details verified"
                checked={doc.issuer.verified}
                onChange={(verified) => setDoc({ ...doc, issuer: { ...doc.issuer, verified } })}
              />
            </FormGrid>
          </>
        )}
      </FormDialog>

      <FormDialog
        open={voiding !== null}
        title={`Void ${text(voiding?.["number"])}`}
        description="Collected charges must be refunded or credited and held deposits returned first. The number is preserved."
        error={error}
        busy={busy}
        disabled={!voidReason.trim()}
        submitLabel="Void document"
        onClose={closeAll}
        onSubmit={() => {
          if (!voiding) return;
          void post(
            `/invoices/${voiding._id}/void`,
            { reason: voidReason.trim() },
            "Document voided.",
            voiding._id,
          ).then((ok) => ok && (setVoiding(null), setVoidReason("")));
        }}
      >
        <Field label="Void reason">
          <Input value={voidReason} onChange={(e) => setVoidReason(e.target.value)} required />
        </Field>
      </FormDialog>

      <FormDialog
        open={payment !== null}
        wide
        title={`Record ${payment?.kind.toLowerCase() ?? "entry"}`}
        description="Ledger entries are append-only. A retried submission returns the original entry."
        error={error}
        busy={busy}
        submitLabel={`Record ${payment?.kind.toLowerCase() ?? "entry"}`}
        onClose={() => (setPayment(null), setPaymentDetail(null), setError(""))}
        onSubmit={() => void submitPayment()}
      >
        {payment && (
          <>
            <FormGrid>
              <Field label="Issued invoice">
                <Choice
                  value={payment.invoiceId}
                  onChange={(e) => void selectPaymentInvoice(e.target.value)}
                >
                  <option value="">Select invoice</option>
                  {payable.map((r) => (
                    <option key={r._id} value={r._id}>
                      {text(r["number"])} · {total(r)}
                    </option>
                  ))}
                </Choice>
              </Field>
              <Field label="Entry kind">
                <Choice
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
                  {adjust && <option>Refund</option>}
                  {adjust && <option>Credit</option>}
                </Choice>
              </Field>
            </FormGrid>
            {paymentDetail && (
              <div className="mt-4" aria-label="Invoice balances">
                <Details
                  items={[
                    ["Charge balance", inr(paymentDetail.balances["chargeBalancePaise"])],
                    ["Deposit due", inr(paymentDetail.balances["depositBalancePaise"])],
                    ["Held deposit", inr(paymentDetail.balances["heldDepositPaise"])],
                    ["Refundable charges", inr(paymentDetail.balances["refundableChargePaise"])],
                    ["Creditable", inr(paymentDetail.balances["adjustedChargesPaise"])],
                  ]}
                />
              </div>
            )}
            {payment.kind === "Refund" && (
              <Field
                label="Original collection"
                hint={
                  source
                    ? `Source ${text(source["number"])}: charge ${inr(source["chargePaise"])}, deposit ${inr(source["depositPaise"])}`
                    : undefined
                }
              >
                <Choice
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
                </Choice>
              </Field>
            )}
            <h3>Amounts (paise)</h3>
            <FormGrid columns={3}>
              <Field label="Business date">
                <Input
                  type="date"
                  max={businessToday()}
                  value={payment.businessDate}
                  onChange={(e) => setPayment({ ...payment, businessDate: e.target.value })}
                />
              </Field>
              <Field label={payment.kind === "Credit" ? "Credit amount" : "Charge amount"}>
                <Input
                  inputMode="numeric"
                  value={payment.chargePaise}
                  onChange={(e) => setPayment({ ...payment, chargePaise: e.target.value })}
                />
              </Field>
              {payment.kind !== "Credit" && (
                <Field label={payment.kind === "Refund" ? "Deposit returned" : "Deposit collected"}>
                  <Input
                    inputMode="numeric"
                    value={payment.depositPaise}
                    onChange={(e) => setPayment({ ...payment, depositPaise: e.target.value })}
                  />
                </Field>
              )}
              {payment.kind !== "Credit" && (
                <>
                  <Field label="Method">
                    <Choice
                      value={payment.method}
                      onChange={(e) => setPayment({ ...payment, method: e.target.value })}
                    >
                      <option>Bank record</option>
                      <option>Cash record</option>
                      <option>Other record</option>
                    </Choice>
                  </Field>
                  <Field label="Payment reference">
                    <Input
                      value={payment.reference}
                      onChange={(e) => setPayment({ ...payment, reference: e.target.value })}
                    />
                  </Field>
                </>
              )}
              <Field
                label={`Reason ${payment.kind === "Collection" ? "(optional)" : "(required)"}`}
              >
                <Input
                  value={payment.reason}
                  onChange={(e) => setPayment({ ...payment, reason: e.target.value })}
                />
              </Field>
            </FormGrid>
          </>
        )}
      </FormDialog>

      <FormDialog
        open={detail !== null}
        wide
        title={
          detail
            ? `${text(detail.invoice["number"]) || "Draft"} · ${text(detail.invoice["kind"])}`
            : "Document"
        }
        description={detail ? `Status: ${text(detail.invoice["status"])}` : undefined}
        onClose={() => setDetail(null)}
      >
        {detail && <InvoiceDetail detail={detail} quoteLabel={quoteLabel} />}
      </FormDialog>
    </LivePage>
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
      <Details
        items={[
          ["Quotation", quoteLabel(i["quoteId"])],
          ["Reservation", i["bookingId"] ? "Linked" : "—"],
          ["Document / due date", `${text(i["documentDate"])} / ${text(i["dueDate"])}`],
          ["Guest", text(s["alias"]) || "—"],
          ["Property", `${text(s["propertyName"])} ${text(s["roomLabel"])}`.trim() || "—"],
          [
            "Issuer",
            `${text(issuer["entity"])}${issuer["gstin"] ? ` · GSTIN ${text(issuer["gstin"])}` : ""} · ${issuer["verified"] ? "verified" : "unverified"}`,
          ],
          ...(i["voidReason"]
            ? ([["Void reason", text(i["voidReason"])]] as Array<[string, string]>)
            : []),
        ]}
      />
      <h3>Charges</h3>
      <Table headers={["Line", "Quantity", "Unit amount", "Tax"]}>
        {lines.map((l, index) => (
          <tr key={`${text(l["lineId"])}-${index}`}>
            <td>{text(l["label"])}</td>
            <td className="ops-num">{text(l["quantity"])}</td>
            <td className="ops-num">{inr(l["unitPaise"])}</td>
            <td>
              {text(l["taxBps"])} bps{l["taxInclusive"] ? " inclusive" : ""}
            </td>
          </tr>
        ))}
      </Table>
      <div className="ops-totals">
        <span>
          Discount <strong>{inr(b["discountPaise"])}</strong>
        </span>
        <span>
          Tax <strong>{inr(b["taxPaise"])}</strong>
        </span>
        <span>
          Charges <strong>{inr(b["chargesPaise"])}</strong>
        </span>
        <span>
          Deposit <strong>{inr(b["depositPaise"])}</strong>
        </span>
        <span className="grand">
          Total <strong>{inr(b["totalPaise"])}</strong>
        </span>
      </div>
      <h3>Balances</h3>
      <Details
        items={[
          ["Collected charges", inr(b["collectedChargePaise"])],
          ["Refunded charges", inr(b["refundedChargePaise"])],
          ["Credits", inr(b["creditedPaise"])],
          ["Charge balance", inr(b["chargeBalancePaise"])],
          ["Deposit collected", inr(b["collectedDepositPaise"])],
          ["Deposit returned", inr(b["returnedDepositPaise"])],
          ["Deposit held", inr(b["heldDepositPaise"])],
          ["Deposit due", inr(b["depositBalancePaise"])],
          ["Outstanding", inr(b["outstandingPaise"])],
        ]}
      />
      <h3>Payment history</h3>
      {!detail.payments.length ? (
        <p className="ops-note">No ledger entries.</p>
      ) : (
        <Table headers={["Entry", "Kind", "Date", "Charge", "Deposit", "Reason"]}>
          {detail.payments.map((p) => (
            <tr key={p._id}>
              <td>{text(p["number"])}</td>
              <td>
                <Badge>{text(p["kind"])}</Badge>
              </td>
              <td>{text(p["businessDate"])}</td>
              <td className="ops-num">{inr(p["chargePaise"])}</td>
              <td className="ops-num">{inr(p["depositPaise"])}</td>
              <td>{text(p["reason"]) || "—"}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
