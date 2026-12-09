import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { localityGuide } from "@/features/explore/domain/inventory";
import { BudgetFields } from "@/features/stay-request/components/budget-fields";
import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  amenityLists,
  kitchenPreferences,
  laundryPreferences,
  mealPreferences,
} from "@/features/stay-request/domain/amenities";
import {
  type Requirement,
  accommodationTypes,
  buildRequirementUrl,
  essentials,
  requirementErrors,
  segments,
  stayCategories,
} from "@/features/stay-request/domain/requirement";
import { markFunnel } from "@/features/stay-request/services/funnel";
import { ApiError, api, submitEnquiry, type EnquiryRequest } from "@/features/auth/api";
import { addNights, iso, stayConfig } from "@/lib/stay-dates";
import { ChevronDown, Copy, MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";

import type { RefObject } from "react";

export function RequirementForm({
  r,
  set,
  formRef,
  utm,
}: {
  r: Requirement;
  set: (next: Partial<Requirement>) => void;
  formRef: RefObject<HTMLFormElement | null>;
  utm: Record<string, string>;
}) {
  const [attempted, setAttempted] = useState(false);
  const [copied, setCopied] = useState("");
  const [submission, setSubmission] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [submissionError, setSubmissionError] = useState("");
  const errors = requirementErrors(r);
  const valid = Object.keys(errors).length === 0;
  const purposeLabel = requestPurposes.find((p) => p.slug === r.purpose)?.label ?? "";
  const url = useMemo(() => buildRequirementUrl(r, purposeLabel, utm), [r, purposeLabel, utm]);
  const err = (k: string) =>
    attempted && errors[k] ? (
      <p className="validation-error" id={`err-${k}`} role="alert">
        {errors[k]}
      </p>
    ) : null;
  const describedBy = (k: string) => (attempted && errors[k] ? `err-${k}` : undefined);
  const focusFirst = () => {
    const k = Object.keys(errors)[0];
    const el = formRef.current?.querySelector<HTMLElement>(`[data-field="${k}"]`);
    el?.focus();
  };
  const onSend = (e: React.MouseEvent) => {
    setAttempted(true);
    if (!valid) {
      e.preventDefault();
      setTimeout(focusFirst, 0);
      return;
    }
    markFunnel("form_valid");
    markFunnel("whatsapp_click");
  };
  const copy = async () => {
    setAttempted(true);
    if (!valid) {
      focusFirst();
      return;
    }
    try {
      await navigator.clipboard.writeText(decodeURIComponent(url.split("?text=")[1] ?? ""));
      setCopied("Request copied");
    } catch {
      setCopied("Copy unavailable — use WhatsApp");
    }
  };
  const submit = async () => {
    setAttempted(true);
    if (!valid) {
      focusFirst();
      return;
    }
    setSubmission("loading");
    setSubmissionError("");
    try {
      const session = await api<{ user: { role: string } }>("/auth/external/session");
      if (session.user.role !== "Customer")
        throw new Error("Sign in with a customer account to submit an enquiry.");
      const payload: EnquiryRequest = {
        kind: "Stay",
        alias: purposeLabel || "Stay enquiry",
        channel: "Web",
        consent: {
          state: "Recorded",
          recordedAt: new Date().toISOString(),
          noticeVersion: "xplore-web-v1",
        },
        preferences: {
          area: r.area,
          landmark: r.landmark,
          roomType: r.accommodation,
          purpose: r.purpose,
          notes: r.notes,
          checkIn: r.from,
          checkOut: r.from ? addNights(r.from, r.nights) : undefined,
          guests: r.guests,
          units: r.units,
        },
        intakeKeyDigest: `web-${r.purpose}-${r.from}-${r.nights}-${r.area}`,
      };
      await submitEnquiry(payload);
      setSubmission("success");
    } catch (error) {
      setSubmission("error");
      setSubmissionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : "Unable to submit enquiry.",
      );
    }
  };
  const amenitySel = amenityLists(r.amenities);
  const amenityCount = amenitySel.must.length + amenitySel.nice.length;
  const toggle = (item: string) =>
    set({
      essentials: r.essentials.includes(item)
        ? r.essentials.filter((x) => x !== item)
        : [...r.essentials, item],
    });
  return (
    <form
      ref={formRef}
      className="sr-form"
      id="find-my-stay"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      aria-labelledby="sr-form-title"
    >
      <h2 id="sr-form-title">Tell us what you need</h2>
      <label className="field-label">
        Area or landmark
        <select
          data-field="area"
          aria-invalid={Boolean(attempted && errors["area"])}
          aria-describedby={describedBy("area")}
          value={r.area}
          onChange={(e) => set({ area: e.target.value })}
        >
          <option value="">Choose an area</option>
          <option>Other / not sure</option>
          {localityGuide.map((l) => (
            <optgroup key={l.name} label={l.name}>
              <option value={l.name}>{l.name} (anywhere)</option>
              {l.landmarks.map((m) => (
                <option key={m} value={`${l.name} · near ${m}`}>
                  Near {m}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      {err("area")}
      <div className="sr-row">
        <label className="field-label">
          Arrival date
          <Input
            data-field="from"
            type="date"
            min={iso(new Date())}
            disabled={r.flexibleDates}
            aria-invalid={Boolean(attempted && errors["from"])}
            aria-describedby={describedBy("from")}
            value={r.from}
            onChange={(e) => set({ from: e.target.value })}
          />
        </label>
        <label className="field-label">
          Checkout
          <Input
            type="date"
            readOnly
            value={
              !r.flexibleDates && r.from && Number.isInteger(r.nights)
                ? addNights(r.from, r.nights)
                : ""
            }
            aria-label="Checkout, calculated from duration"
          />
        </label>
      </div>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={r.flexibleDates}
          onChange={(e) =>
            set({ flexibleDates: e.target.checked, from: e.target.checked ? "" : r.from })
          }
        />
        My dates are flexible
      </label>
      {err("from")}
      <label className="field-label">
        Nights ({stayConfig.minimumNights}–{stayConfig.maximumNights}, inclusive)
        <Input
          data-field="nights"
          type="number"
          inputMode="numeric"
          min={5}
          max={28}
          step={1}
          aria-invalid={Boolean(attempted && errors["nights"])}
          aria-describedby={describedBy("nights")}
          value={Number.isFinite(r.nights) ? r.nights : ""}
          onChange={(e) => set({ nights: e.target.value === "" ? NaN : Number(e.target.value) })}
        />
      </label>
      <div className="duration-presets" aria-label="Duration presets">
        {stayConfig.presets.map((n) => (
          <Button
            type="button"
            key={n}
            size="sm"
            variant={r.nights === n ? "default" : "outline"}
            onClick={() => set({ nights: n })}
          >
            {n === 28 ? "1 month" : `${n} nights`}
          </Button>
        ))}
      </div>
      <p className="fine-print">1 month = 28 nights</p>
      {err("nights")}
      <div className="sr-row">
        <label className="field-label">
          Guests
          <Input
            data-field="guests"
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            value={Number.isFinite(r.guests) ? r.guests : ""}
            aria-invalid={Boolean(attempted && errors["guests"])}
            onChange={(e) => set({ guests: e.target.value === "" ? NaN : Number(e.target.value) })}
          />
        </label>
        <label className="field-label">
          What brings you here?
          <select
            data-field="purpose"
            value={r.purpose}
            aria-invalid={Boolean(attempted && errors["purpose"])}
            aria-describedby={describedBy("purpose")}
            onChange={(e) => set({ purpose: e.target.value })}
          >
            <option value="">Choose a purpose</option>
            {requestPurposes.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {err("guests")}
      {err("purpose")}
      <div className="sr-row">
        <label className="field-label">
          Stay type
          <select
            data-field="stay"
            value={r.category}
            aria-invalid={Boolean(attempted && errors["stay"])}
            aria-describedby={describedBy("stay")}
            onChange={(e) => set({ category: e.target.value })}
          >
            <option value="">Choose</option>
            {stayCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Accommodation
          <select value={r.accommodation} onChange={(e) => set({ accommodation: e.target.value })}>
            <option value="">Choose</option>
            {accommodationTypes.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      {err("stay")}
      <div data-field="budget" tabIndex={-1}>
        <BudgetFields
          idPrefix="sr-budget"
          value={r.budget}
          nights={Number.isInteger(r.nights) ? r.nights : undefined}
          onChange={(budget) => set({ budget })}
          showTotal={false}
          showError={attempted}
        />
      </div>
      {attempted && errors["budget"] && !r.budget.band && err("budget")}
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={r.budgetFlexible}
          onChange={(e) => set({ budgetFlexible: e.target.checked })}
        />
        My budget is flexible
      </label>
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={r.lowDeposit}
          onChange={(e) => set({ lowDeposit: e.target.checked })}
        />
        I’d prefer low-deposit options
      </label>
      <p className="fine-print sr-amenity-summary" aria-live="polite">
        {amenityCount
          ? `${amenityCount} amenit${amenityCount === 1 ? "y" : "ies"} selected (${amenitySel.must.length} must have, ${amenitySel.nice.length} nice to have).`
          : "Want specific amenities?"}{" "}
        <a href="#amenities">{amenityCount ? "Edit" : "Choose amenities"}</a>
      </p>
      <details className="sr-more">
        <summary>
          More details (optional) <ChevronDown />
        </summary>
        <label className="field-label">
          Maximum refundable deposit (₹, optional)
          <Input
            data-field="deposit"
            type="number"
            inputMode="numeric"
            min={0}
            value={r.maxDeposit}
            aria-invalid={Boolean(attempted && errors["deposit"])}
            aria-describedby={describedBy("deposit")}
            onChange={(e) => set({ maxDeposit: e.target.value })}
          />
        </label>
        {err("deposit")}
        <div className="sr-row">
          <label className="field-label">
            Meals
            <select value={r.meal} onChange={(e) => set({ meal: e.target.value })}>
              <option value="">No preference</option>
              {mealPreferences.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Kitchen
            <select value={r.kitchen} onChange={(e) => set({ kitchen: e.target.value })}>
              <option value="">No preference</option>
              {kitchenPreferences.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field-label">
          Laundry
          <select value={r.laundry} onChange={(e) => set({ laundry: e.target.value })}>
            <option value="">No preference</option>
            {laundryPreferences.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          I am a
          <select value={r.segment} onChange={(e) => set({ segment: e.target.value })}>
            <option value="">Prefer not to say</option>
            {segments.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Rooms / beds needed (optional)
          <Input
            data-field="units"
            type="number"
            inputMode="numeric"
            min={1}
            value={r.units}
            onChange={(e) => set({ units: e.target.value })}
          />
        </label>
        {err("units")}
        <label className="field-label">
          Total budget for the stay (₹, optional)
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            value={r.budget.total}
            onChange={(e) => set({ budget: { ...r.budget, total: e.target.value } })}
          />
        </label>
        <fieldset>
          <legend className="field-label">Other needs</legend>
          <div className="grid grid-cols-2 gap-2">
            {essentials.map((x) => (
              <label key={x} className="checkbox-label">
                <input
                  type="checkbox"
                  checked={r.essentials.includes(x)}
                  onChange={() => toggle(x)}
                />
                {x}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field-label">
          Expected arrival time
          <Input type="time" value={r.arrival} onChange={(e) => set({ arrival: e.target.value })} />
        </label>
        <label className="field-label">
          Workplace, college or landmark
          <Input
            maxLength={80}
            value={r.landmark}
            onChange={(e) => set({ landmark: e.target.value })}
          />
        </label>
        <label className="field-label">
          Notes
          <Textarea
            maxLength={300}
            value={r.notes}
            onChange={(e) => set({ notes: e.target.value })}
            placeholder="Anything that helps us shortlist"
          />
        </label>
        <p className="fine-print">
          Please don’t share medical, financial or other sensitive details here.
        </p>
      </details>
      <Button asChild size="lg" className="w-full sr-send">
        <a
          href={valid ? url : "#find-my-stay"}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onSend}
        >
          <MessageCircle />
          Send on WhatsApp
        </a>
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={copy}>
        <Copy />
        {copied || "Copy my request instead"}
      </Button>
      <Button
        type="button"
        className="w-full"
        onClick={() => void submit()}
        disabled={submission === "loading"}
      >
        {submission === "loading" ? "Submitting…" : "Submit enquiry"}
      </Button>
      {submission === "success" && <p role="status">Enquiry submitted successfully.</p>}
      {submissionError && (
        <p role="alert" className="validation-error">
          {submissionError}
        </p>
      )}
      <p className="fine-print text-center" aria-live="polite">
        Opens WhatsApp with your request written out. Nothing is sent until you press send there.
      </p>
    </form>
  );
}
