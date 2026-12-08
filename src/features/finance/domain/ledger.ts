import type { Filters } from "@/features/admin/domain/reporting";
import type { Workspace } from "@/features/admin/domain/workspace-schema";
import type { Invoice } from "@/features/finance/domain/finance-schema";
import { expiryMs } from "@/features/finance/domain/pricing";
import { id } from "@/lib/record-id";
import { today, validDate } from "@/lib/stay-dates";
import { paymentSchema, type Payment } from "./finance-schema";
import { safe, totals } from "./money";
import { quoteStatus } from "./quote-validation";
import { assertSyntheticText, trainingDocumentNumber } from "./training-documents";

export function invoiceLedger(w: Pick<Workspace, "finance">, i: Invoice) {
  const credit = w.finance.credits
    .filter((c) => c.invoiceId === i.id)
    .reduce((s, c) => s + c.amount, 0);
  const payments = w.finance.payments.filter((p) => p.invoiceId === i.id);
  const paid = payments.reduce((s, p) => s + (p.kind === "Refund" ? -p.charges : p.charges), 0);
  const held = payments.reduce((s, p) => s + (p.kind === "Refund" ? -p.deposit : p.deposit), 0);
  const adjusted = i.void ? 0 : i.snapshot.charges - credit;
  const chargeBalance = Math.max(0, adjusted - paid);
  const depositCollected = payments
    .filter((p) => p.kind === "Collection")
    .reduce((s, p) => s + p.deposit, 0);
  const depositBalance = i.void ? 0 : Math.max(0, i.snapshot.deposit - depositCollected);
  const balance = chargeBalance + depositBalance;
  const status = i.void
    ? "Void"
    : !i.issued
      ? "Draft"
      : balance === 0
        ? "Paid"
        : i.due < today()
          ? "Overdue"
          : paid + held > 0
            ? "Part-paid"
            : "Issued";
  return { credit, paid, held, adjusted, chargeBalance, depositBalance, balance, status };
}

export function financeInvoices(w: Workspace, f: Filters, status = "") {
  return w.finance.invoices.filter((i) => {
    const s = i.snapshot;
    return (
      (!f.property || s.propertyId === f.property) &&
      (!f.zone || s.zone === f.zone) &&
      (!f.from || i.date >= f.from) &&
      (!f.to || i.date <= f.to) &&
      (!status || invoiceLedger(w, i).status === status) &&
      `${i.number} ${s.alias} ${s.propertyName}`.toLowerCase().includes(f.query.toLowerCase())
    );
  });
}

export function financeMetrics(w: Workspace, f: Filters) {
  const invoices = financeInvoices(w, f).filter((i) => i.issued && !i.void && i.kind === "Invoice");
  const ledgers = invoices.map((i) => invoiceLedger(w, i));
  const ids = new Set(invoices.map((i) => i.id));
  return {
    count: invoices.length,
    receivables: ledgers.reduce((s, l) => s + l.chargeBalance, 0),
    collection: ledgers.reduce((s, l) => s + l.paid, 0),
    deposit: ledgers.reduce((s, l) => s + l.held, 0),
    expected: ledgers.reduce((s, l) => s + l.adjusted, 0),
    due: invoices.filter((i) => invoiceLedger(w, i).balance > 0 && i.due <= today()).length,
    expiring: w.quotes.filter(
      (q) =>
        q.finance &&
        q.approved &&
        ["Approved", "Shared"].includes(quoteStatus(q)) &&
        expiryMs(q.finance.expiryIST) < Date.now() + 86400000 &&
        (!f.property || q.finance.propertyId === f.property) &&
        (!f.zone || q.finance.zone === f.zone) &&
        (!f.from || q.created >= f.from) &&
        (!f.to || q.created <= f.to) &&
        `${q.finance.number} ${q.finance.alias}`.toLowerCase().includes(f.query.toLowerCase()),
    ).length,
    collections: w.finance.payments.filter((p) => ids.has(p.invoiceId)).length,
  };
}

export function financeCsv(w: Workspace, f: Filters, status = "") {
  const rows = [
    [
      "Training document",
      "Kind",
      "Alias",
      "Property",
      "Zone",
      "Date",
      "Status",
      "Charge paise",
      "Tax paise",
      "Deposit paise",
      "Collected charge paise",
      "Held deposit paise",
      "Balance paise",
    ],
    ...financeInvoices(w, f, status).map((i) => {
      const l = invoiceLedger(w, i);
      return [
        i.number || "Draft",
        i.kind,
        i.snapshot.alias,
        i.snapshot.propertyName,
        i.snapshot.zone,
        i.date,
        l.status,
        i.snapshot.charges,
        i.snapshot.tax,
        i.snapshot.deposit,
        l.paid,
        l.held,
        l.balance,
      ];
    }),
  ];
  return rows
    .map((row) =>
      row
        .map((value) => {
          const s = String(value);
          return '"' + (/^[\s]*[=+@-]|^[\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
}

export type LedgerAction =
  | { type: "invoiceCreate"; quoteId: string; bookingId: string; kind: Invoice["kind"] }
  | { type: "invoiceEdit"; value: Invoice }
  | { type: "invoiceIssue"; id: string }
  | { type: "invoiceVoid"; id: string; reason: string }
  | { type: "payment"; value: Omit<Payment, "id" | "number"> }
  | { type: "credit"; invoiceId: string; amount: number; reason: string };

export function applyLedgerAction(
  w: Pick<Workspace, "bookings" | "quotes" | "finance">,
  a: LedgerAction,
): string {
  const f = w.finance;
  switch (a.type) {
    case "invoiceCreate": {
      const q = w.quotes.find((q) => q.id === a.quoteId && !q.archived);
      if (!q?.approved || !q.finance || !["Approved", "Shared"].includes(quoteStatus(q)))
        throw new Error(
          "Select an approved unexpired finance quote. Legacy quotes need a finance version.",
        );
      const b = w.bookings.find(
        (b) =>
          b.id === a.bookingId &&
          b.quoteId === q.id &&
          !b.archived &&
          ["Confirmed", "Checked-in", "Checked-out"].includes(b.status),
      );
      if (a.kind === "Invoice" && !b)
        throw new Error("Invoice requires an explicitly confirmed reservation.");
      if (f.invoices.some((i) => i.quoteId === q.id && i.kind === a.kind && !i.void))
        throw new Error("A non-void document already exists for this quote.");
      const i: Invoice = {
        id: id("invoice"),
        number: "",
        kind: a.kind,
        quoteId: q.id,
        bookingId: b?.id ?? "",
        date: today(),
        due: today(),
        issued: false,
        void: false,
        reason: "",
        issuer: {
          entity: f.config.entity,
          gstin: f.config.gstin,
          address: f.config.address,
          verified: f.config.verified,
        },
        snapshot: structuredClone(q.finance),
        created: new Date().toISOString(),
      };
      f.invoices.push(i);
      return i.id;
    }
    case "invoiceEdit": {
      const i = f.invoices.find((i) => i.id === a.value.id);
      if (!i || i.issued || i.void)
        throw new Error("Issued documents are immutable; use a credit note or void reason.");
      if (
        a.value.quoteId !== i.quoteId ||
        a.value.bookingId !== i.bookingId ||
        a.value.kind !== i.kind ||
        a.value.number !== i.number
      )
        throw new Error("Document identity cannot change.");
      if (!validDate(a.value.date) || !validDate(a.value.due) || a.value.due < a.value.date)
        throw new Error("Valid invoice and due dates required.");
      assertSyntheticText(a.value.snapshot.lines.map((l) => l.label).join("\n"));
      const t = totals(
        a.value.snapshot.lines,
        a.value.snapshot.discount,
        a.value.snapshot.deposit,
        a.value.snapshot.token,
      );
      i.date = a.value.date;
      i.due = a.value.due;
      i.snapshot = {
        ...structuredClone(i.snapshot),
        lines: structuredClone(a.value.snapshot.lines),
        discount: a.value.snapshot.discount,
        deposit: a.value.snapshot.deposit,
        token: a.value.snapshot.token,
        net: t.net,
        tax: t.tax,
        charges: t.charges,
        total: t.total,
        balance: t.balance,
      };
      return i.id;
    }
    case "invoiceIssue": {
      const i = f.invoices.find((i) => i.id === a.id);
      if (!i || i.issued || i.void) throw new Error("Select an unissued draft.");
      if (!validDate(i.date) || !validDate(i.due) || i.due < i.date)
        throw new Error("Valid invoice and due dates required.");
      if (
        i.kind === "Invoice" &&
        !w.bookings.some((b) => b.id === i.bookingId && b.status !== "Cancelled")
      )
        throw new Error("Reservation must remain confirmed before issue.");
      i.number =
        i.kind === "Invoice"
          ? trainingDocumentNumber("INV", f.nextInvoice++)
          : trainingDocumentNumber("PF", f.nextProforma++);
      i.issued = true;
      return i.id;
    }
    case "invoiceVoid": {
      const i = f.invoices.find((i) => i.id === a.id);
      if (!i || i.void || !a.reason.trim())
        throw new Error("A cancellation / void reason is required.");
      assertSyntheticText(a.reason);
      const ledger = invoiceLedger(w, i);
      if (ledger.paid || ledger.held)
        throw new Error("Record charge credits and refunds / deposit return before voiding.");
      i.void = true;
      i.reason = a.reason;
      return i.id;
    }
    case "payment": {
      const p = a.value;
      safe(p.charges);
      safe(p.deposit);
      if (
        !validDate(p.date) ||
        p.date > today() ||
        p.charges + p.deposit <= 0 ||
        !p.reference.trim()
      )
        throw new Error("Record a positive collection/refund, date and synthetic reference.");
      assertSyntheticText(p.reference + "\n" + p.reason);
      const i = f.invoices.find((i) => i.id === p.invoiceId);
      if (!i || !i.issued || i.void || i.kind !== "Invoice")
        throw new Error("Collections require an issued non-void invoice, not pro forma.");
      const l = invoiceLedger(w, i);
      if (p.kind === "Collection" && (p.charges > l.chargeBalance || p.deposit > l.depositBalance))
        throw new Error("Overpayment: charge or deposit allocation exceeds balance.");
      if (p.kind === "Refund") {
        if (!p.reason.trim()) throw new Error("Refund reason required.");
        if (p.deposit > l.held || p.charges > Math.max(0, l.paid - l.adjusted))
          throw new Error("Refund exceeds held deposit or credited collected charges.");
      }
      const record: Payment = {
        ...p,
        id: id("payment"),
        number: trainingDocumentNumber(p.kind === "Refund" ? "REF" : "RCPT", f.nextReceipt++),
      };
      f.payments.push(paymentSchema.parse(record));
      return record.id;
    }
    case "credit": {
      const i = f.invoices.find((i) => i.id === a.invoiceId);
      safe(a.amount);
      if (
        !i ||
        !i.issued ||
        i.void ||
        i.kind !== "Invoice" ||
        !a.reason.trim() ||
        a.amount <= 0 ||
        a.amount > invoiceLedger(w, i).adjusted
      )
        throw new Error("Credit needs issued invoice, positive amount within charges and reason.");
      assertSyntheticText(a.reason);
      f.credits.push({
        id: id("credit"),
        number: trainingDocumentNumber("CN", f.nextCredit++),
        invoiceId: i.id,
        amount: a.amount,
        reason: a.reason,
        date: today(),
      });
      return i.id;
    }
  }
}
