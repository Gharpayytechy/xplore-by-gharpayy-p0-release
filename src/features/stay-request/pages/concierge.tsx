import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localityGuide } from "@/features/explore/domain/inventory";
import { BudgetFields } from "@/features/stay-request/components/budget-fields";
import { type Utm, Shell, confirmNote } from "@/features/stay-request/components/campaign-shell";
import { NightsField } from "@/features/stay-request/components/compact-form";
import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  amenityGroups,
  amenityLists,
  cycleAmenity,
} from "@/features/stay-request/domain/amenities";
import {
  type Requirement,
  accommodationTypes,
  blankRequirement,
  buildRequirementUrl,
  optionalRequirementErrors,
  stayCategories,
} from "@/features/stay-request/domain/requirement";
import { externalChatAttributes, purposeIntents } from "@/features/stay-request/domain/variants";
import { markFunnel } from "@/features/stay-request/services/funnel";
import { iso } from "@/lib/stay-dates";
import { ArrowLeft, ArrowRight, MessageCircle } from "lucide-react";
import { useRef, useState } from "react";

const conciergeSteps = [
  "area",
  "dates",
  "guests",
  "purpose",
  "stay",
  "budget",
  "extras",
  "review",
] as const;

export function ConciergePage({ utm }: { utm: Utm }) {
  const [step, setStep] = useState(0);
  const [r, setR] = useState<Requirement>(blankRequirement);
  const head = useRef<HTMLHeadingElement>(null);
  const set = (n: Partial<Requirement>) => setR({ ...r, ...n });
  const errors = optionalRequirementErrors(r);
  const valid = Object.keys(errors).length === 0;
  const purposeLabel = requestPurposes.find((p) => p.slug === r.purpose)?.label ?? "";
  const go = (d: number) => {
    setStep((s) => Math.min(conciergeSteps.length - 1, Math.max(0, s + d)));
    setTimeout(() => head.current?.focus(), 0);
  };
  const k = conciergeSteps[step] ?? "review";
  const am = amenityLists(r.amenities);
  const q: Record<(typeof conciergeSteps)[number], string> = {
    area: "Where in Bengaluru?",
    dates: "When and for how long?",
    guests: "How many people?",
    purpose: "What brings you here?",
    stay: "What kind of stay?",
    budget: "What daily budget feels right?",
    extras: "Anything you need?",
    review: "Here’s your request",
  };
  const blockedStep =
    (k === "dates" && (errors["nights"] || errors["from"])) ||
    (k === "guests" && errors["guests"]) ||
    (k === "budget" && errors["budget"]);
  return (
    <Shell variant="concierge" utm={utm}>
      <section className="page-width sh-hero sh-concierge">
        <span className="hero-kicker">YOUR STAY CONCIERGE</span>
        <h1>
          Let’s find your stay, <em>one question at a time.</em>
        </h1>
        <div className="sr-form sh-card" role="group" aria-labelledby="sh-step-q">
          <p className="fine-print">
            Step {step + 1} of {conciergeSteps.length}
          </p>
          <div className="sh-progress" aria-hidden>
            <span style={{ width: `${((step + 1) / conciergeSteps.length) * 100}%` }} />
          </div>
          <h2 id="sh-step-q" ref={head} tabIndex={-1}>
            {q[k]}
          </h2>
          {k === "area" && (
            <div className="sh-choices">
              {["Other / not sure", ...localityGuide.map((l) => l.name)].map((a) => (
                <Button
                  key={a}
                  type="button"
                  variant={r.area === a ? "default" : "outline"}
                  aria-pressed={r.area === a}
                  onClick={() => set({ area: a })}
                >
                  {a}
                </Button>
              ))}
            </div>
          )}
          {k === "dates" && (
            <>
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
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={r.flexibleDates}
                  onChange={(e) => set({ flexibleDates: e.target.checked, from: "" })}
                />
                Dates are flexible
              </label>
              <NightsField r={r} set={set} />
              {(errors["nights"] || errors["from"]) && (
                <p className="validation-error" role="alert">
                  {errors["nights"] ?? errors["from"]}
                </p>
              )}
            </>
          )}
          {k === "guests" && (
            <label className="field-label">
              Guests
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={12}
                value={Number.isFinite(r.guests) ? r.guests : ""}
                onChange={(e) =>
                  set({ guests: e.target.value === "" ? NaN : Number(e.target.value) })
                }
              />
              {errors["guests"] && (
                <span className="validation-error" role="alert">
                  {errors["guests"]}
                </span>
              )}
            </label>
          )}
          {k === "purpose" && (
            <div className="sh-choices">
              {purposeIntents.map((i) => (
                <Button
                  key={i.id}
                  type="button"
                  variant={r.purpose === i.purpose ? "default" : "outline"}
                  aria-pressed={r.purpose === i.purpose}
                  onClick={() => set({ purpose: i.purpose ?? "" })}
                >
                  {i.label}
                </Button>
              ))}
            </div>
          )}
          {k === "stay" && (
            <>
              <p className="field-label">Stay type</p>
              <div className="sh-choices">
                {stayCategories.map((c) => (
                  <Button
                    key={c}
                    type="button"
                    variant={r.category === c ? "default" : "outline"}
                    aria-pressed={r.category === c}
                    onClick={() => set({ category: c })}
                  >
                    {c}
                  </Button>
                ))}
              </div>
              <p className="field-label">Room</p>
              <div className="sh-choices">
                {accommodationTypes.map((c) => (
                  <Button
                    key={c}
                    type="button"
                    variant={r.accommodation === c ? "default" : "outline"}
                    aria-pressed={r.accommodation === c}
                    onClick={() => set({ accommodation: c })}
                  >
                    {c}
                  </Button>
                ))}
              </div>
            </>
          )}
          {k === "budget" && (
            <BudgetFields
              idPrefix="cg-budget"
              value={r.budget}
              nights={Number.isInteger(r.nights) ? r.nights : undefined}
              onChange={(budget) => set({ budget })}
              showTotal={false}
            />
          )}
          {k === "extras" && (
            <>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={r.lowDeposit}
                  onChange={(e) => set({ lowDeposit: e.target.checked })}
                />
                I’d prefer low-deposit options
              </label>
              <div className="sh-choices">
                {amenityGroups
                  .flatMap((g) => g.items)
                  .map((a) => (
                    <Button
                      key={a.id}
                      type="button"
                      size="sm"
                      variant={r.amenities[a.id] ? "default" : "outline"}
                      aria-pressed={Boolean(r.amenities[a.id])}
                      onClick={() => set({ amenities: cycleAmenity(r.amenities, a.id) })}
                    >
                      {a.label}
                      {r.amenities[a.id] === "nice"
                        ? " (nice to have)"
                        : r.amenities[a.id] === "must"
                          ? " (must)"
                          : ""}
                    </Button>
                  ))}
              </div>
              <p className="fine-print">{confirmNote}</p>
            </>
          )}
          {k === "review" && (
            <dl className="sh-review">
              {[
                ["Area", r.area],
                ["Check-in", r.flexibleDates ? "Flexible" : r.from],
                ["Nights", String(r.nights)],
                ["Guests", String(r.guests)],
                ["Purpose", purposeLabel],
                ["Stay", [r.category, r.accommodation].filter(Boolean).join(" · ")],
                ["Amenities", [...am.must, ...am.nice].join(", ")],
                ["Deposit", r.lowDeposit ? "Low deposit preferred" : ""],
              ].map(([a, b]) => (
                <div key={a}>
                  <dt>{a}</dt>
                  <dd>{b || "Skipped"}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="sh-step-nav">
            <Button type="button" variant="ghost" disabled={step === 0} onClick={() => go(-1)}>
              <ArrowLeft />
              Back
            </Button>
            {k !== "review" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => go(1)}
                  disabled={Boolean(blockedStep)}
                >
                  Skip
                </Button>
                <Button type="button" onClick={() => go(1)} disabled={Boolean(blockedStep)}>
                  Next
                  <ArrowRight />
                </Button>
              </>
            ) : (
              <Button asChild>
                <a
                  href={valid ? buildRequirementUrl(r, purposeLabel, utm, "concierge") : "#"}
                  {...externalChatAttributes}
                  onClick={(e) => {
                    if (!valid) e.preventDefault();
                    else markFunnel("whatsapp_click");
                  }}
                >
                  <MessageCircle />
                  Send on WhatsApp
                </a>
              </Button>
            )}
          </div>
        </div>
      </section>
    </Shell>
  );
}
