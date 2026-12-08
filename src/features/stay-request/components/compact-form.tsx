import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localityGuide } from "@/features/explore/domain/inventory";
import { BudgetFields } from "@/features/stay-request/components/budget-fields";
import { type Utm } from "@/features/stay-request/components/campaign-shell";
import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  type Requirement,
  accommodationTypes,
  blankRequirement,
  buildRequirementUrl,
  optionalRequirementErrors,
  stayCategories,
} from "@/features/stay-request/domain/requirement";
import type { VariantId } from "@/features/stay-request/domain/variants";
import { externalChatAttributes } from "@/features/stay-request/domain/variants";
import { markFunnel } from "@/features/stay-request/services/funnel";
import { addNights, iso, stayConfig } from "@/lib/stay-dates";
import { MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";

/** Structured, validated compact form. Blank optional answers are omitted, never guessed. */
export function CompactForm({
  variant,
  utm,
  preset,
  purposeSlug = "",
  title = "Tell us what you need",
  sticky = false,
  withDetails = false,
}: {
  variant: VariantId;
  utm: Utm;
  preset?: Partial<Requirement>;
  purposeSlug?: string;
  title?: string;
  sticky?: boolean;
  withDetails?: boolean;
}) {
  const [r, setR] = useState<Requirement>(() => ({
    ...blankRequirement(),
    purpose: purposeSlug,
    ...preset,
  }));
  const [attempted, setAttempted] = useState(false);
  const errors = optionalRequirementErrors(r);
  const valid = Object.keys(errors).length === 0;
  const purposeLabel = requestPurposes.find((p) => p.slug === r.purpose)?.label ?? "";
  const url = useMemo(
    () => buildRequirementUrl(r, purposeLabel, utm, variant),
    [r, purposeLabel, utm, variant],
  );
  const set = (n: Partial<Requirement>) => setR({ ...r, ...n });
  const err = (k: string) =>
    attempted && errors[k] ? (
      <p className="validation-error" role="alert">
        {errors[k]}
      </p>
    ) : null;
  return (
    <form
      className="sr-form sh-form"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      aria-label={title}
    >
      <h2>{title}</h2>
      <p className="fine-print">Every field is optional. Skip anything you’re unsure about.</p>
      <label className="field-label">
        Area or landmark
        <select value={r.area} onChange={(e) => set({ area: e.target.value })}>
          <option value="">Not sure yet</option>
          <option>Other / not sure</option>
          {localityGuide.map((l) => (
            <option key={l.name} value={l.name}>
              {l.name}
            </option>
          ))}
        </select>
      </label>
      <div className="sr-row">
        <label className="field-label">
          Check-in
          <Input
            type="date"
            min={iso(new Date())}
            disabled={r.flexibleDates}
            value={r.from}
            onChange={(e) => set({ from: e.target.value })}
          />
        </label>
        <label className="field-label">
          Guests
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={12}
            value={Number.isFinite(r.guests) ? r.guests : ""}
            onChange={(e) => set({ guests: e.target.value === "" ? NaN : Number(e.target.value) })}
          />
        </label>
      </div>
      {err("from")}
      {err("guests")}
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={r.flexibleDates}
          onChange={(e) => set({ flexibleDates: e.target.checked, from: "" })}
        />
        Dates are flexible
      </label>
      <NightsField r={r} set={set} />
      {err("nights")}
      {r.from && !r.flexibleDates && Number.isInteger(r.nights) && (
        <p className="fine-print">Checkout {addNights(r.from, r.nights)}</p>
      )}
      <BudgetFields
        idPrefix={`${variant}-budget`}
        value={r.budget}
        nights={Number.isInteger(r.nights) ? r.nights : undefined}
        onChange={(budget) => set({ budget })}
        showTotal={false}
        showError={attempted}
      />
      {err("budget")}
      {withDetails && (
        <>
          <div className="sr-row">
            <label className="field-label">
              Stay type
              <select value={r.category} onChange={(e) => set({ category: e.target.value })}>
                <option value="">Open</option>
                {stayCategories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              Room
              <select
                value={r.accommodation}
                onChange={(e) => set({ accommodation: e.target.value })}
              >
                <option value="">Open</option>
                {accommodationTypes.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={r.lowDeposit}
              onChange={(e) => set({ lowDeposit: e.target.checked })}
            />
            I’d prefer low-deposit options
          </label>
        </>
      )}
      <div className={sticky ? "sh-sticky-send" : ""}>
        <Button asChild size="lg" className="w-full sr-send">
          <a
            href={valid ? url : "#"}
            {...externalChatAttributes}
            onClick={(e) => {
              setAttempted(true);
              if (!valid) {
                e.preventDefault();
                return;
              }
              markFunnel("whatsapp_click");
            }}
          >
            <MessageCircle />
            Send on WhatsApp
          </a>
        </Button>
      </div>
    </form>
  );
}

export function NightsField({
  r,
  set,
}: {
  r: Requirement;
  set: (n: Partial<Requirement>) => void;
}) {
  return (
    <>
      <label className="field-label">
        Nights ({stayConfig.minimumNights}–{stayConfig.maximumNights})
        <Input
          type="number"
          inputMode="numeric"
          min={5}
          max={28}
          step={1}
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
    </>
  );
}
