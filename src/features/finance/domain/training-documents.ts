import type { Quote } from "@/features/admin/domain/workspace-schema";
import { nights } from "@/lib/stay-dates";
import { inr, money } from "./money";
import { quoteStatus } from "./quote-validation";

export function trainingDocumentNumber(prefix: string, count: number) {
  return `TR-${prefix}-${String(count).padStart(5, "0")}`;
}

export function assertSyntheticText(value: string) {
  if (
    /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/.test(value) ||
    /\+?\d[\d ()-]{8,}\d/.test(value.replace(/\d{4}-\d{2}-\d{2}/g, "")) ||
    /https?:\/\//i.test(value)
  )
    throw new Error("Use synthetic text only; no phone, email or live payment links.");
}

export function quoteMessage(q: Quote) {
  const s = q.finance;
  if (!s)
    return `TRAINING DOCUMENT\nLegacy quotation v${q.version}\nTotal ${inr(money(q.total.toFixed(2)))}`;
  return `GHARPAYY — TRAINING QUOTATION (not an actual offer)\n${s.number} / v${q.version} · ${quoteStatus(q)}\nCustomer alias: ${s.alias}\nProperty: ${s.propertyName}\nRoom: ${s.room}\nDates: ${q.from} → ${q.to} (${nights(q.from, q.to)} nights)\nGuests: ${s.guests} · units: ${q.quantity}\nBasis: ${s.basis}\n${s.lines.map((l) => `${l.label}: ${l.quantity} × ${inr(l.unitPaise)} · tax ${l.taxBps / 100}% ${l.inclusive ? "inclusive" : "exclusive"}`).join("\n")}\nDiscount: ${inr(s.discount)}\nStay charges: ${inr(s.charges)} (tax ${inr(s.tax)})\nRefundable deposit: ${inr(s.deposit)}\nTotal: ${inr(s.total)}\nToken requested (not collected): ${inr(s.token)}\nBalance after token: ${inr(s.balance)}\nValid until: ${s.expiryIST.replace("T", " ")} IST\nTerms: ${s.terms}${s.paymentInstruction ? "\nTraining instructions: " + s.paymentInstruction : ""}`;
}

export const trainingShare = (message: string) =>
  `https://api.whatsapp.com/send?text=${encodeURIComponent(message)}`;
