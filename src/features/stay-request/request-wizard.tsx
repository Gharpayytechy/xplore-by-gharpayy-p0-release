import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, MessageCircle, Pencil, icons } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { addNights, iso, localityGuide, stayConfig } from "@/features/explore/inventory";
import { BudgetFields } from "@/features/explore/budget-fields";
import { allAmenities, amenityLists, cycleAmenity } from "@/features/explore/amenities";
import { dailyBudgetText } from "@/features/explore/budget";
import {
  accommodationTypes,
  blankRequirement,
  buildRequirementUrl,
  markFunnel,
  optionalRequirementErrors,
  segments,
  stayCategories,
  type Requirement,
} from "./requirement";
import { requestPurposes } from "./landing";
import { buildChatUrl, type VariantId } from "./variants";
import {
  applyScenario,
  conditionalFields,
  scenarioById,
  scenarios,
  type Scenario,
} from "./wizard-scenarios";

type Utm = Record<string, string>;
type StepId = "scenario" | "basics" | "stay" | "review";
const stepKeys: Record<StepId, string[]> = {
  scenario: [],
  basics: ["nights", "from", "guests", "units"],
  stay: ["budget", "deposit"],
  review: [],
};
const familyFriendly = "Family-friendly";
const Icon = ({ name }: { name: string }) => {
  const I = icons[name as keyof typeof icons];
  return I ? <I aria-hidden /> : null;
};

// Shared by route adapters and tests; intentionally exported beside the wizard.
// eslint-disable-next-line react-refresh/only-export-components
export function stepsFor(scenarioId?: string): StepId[] {
  return scenarioById(scenarioId)
    ? ["basics", "stay", "review"]
    : ["scenario", "basics", "stay", "review"];
}

/** Reusable step-by-step request modal. Nothing leaves the page until the final, explicit WhatsApp action. */
export function XploreRequestWizard({
  open,
  onOpenChange,
  variant,
  utm = {},
  scenarioId,
  initial,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  variant: VariantId;
  utm?: Utm;
  scenarioId?: string;
  initial?: Partial<Requirement>;
}) {
  const build = (sc?: Scenario) => applyScenario({ ...blankRequirement(), ...initial }, sc);
  const [sc, setSc] = useState<Scenario | undefined>(scenarioById(scenarioId));
  const [r, setR] = useState<Requirement>(() => build(scenarioById(scenarioId)));
  const [steps] = useState<StepId[]>(() => stepsFor(scenarioId));
  const [i, setI] = useState(0);
  const [tried, setTried] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const step = steps[i] ?? "review";
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    title.current?.focus({ preventScroll: true });
  }, [i]);
  const set = (n: Partial<Requirement>) => setR((prev) => ({ ...prev, ...n }));
  const errors = optionalRequirementErrors(r);
  const stepErr = stepKeys[step].filter((k) => errors[k]);
  const purposeLabel = requestPurposes.find((p) => p.slug === r.purpose)?.label ?? "";
  const url = useMemo(
    () => buildRequirementUrl(r, purposeLabel, utm, variant),
    [r, purposeLabel, utm, variant],
  );
  const next = () => {
    setTried(true);
    if (stepErr.length) return;
    setTried(false);
    setI((x) => Math.min(steps.length - 1, x + 1));
  };
  const back = () => setI((x) => Math.max(0, x - 1));
  const goTo = (s: StepId) => {
    const n = steps.indexOf(s);
    if (n >= 0) setI(n);
  };
  const err = (k: string) =>
    tried && errors[k] ? (
      <p className="validation-error" role="alert">
        {errors[k]}
      </p>
    ) : null;
  const cond = sc?.conditional ? conditionalFields[sc.conditional] : undefined;
  const heads: Record<StepId, [string, string]> = {
    scenario: [
      "What brings you to Bengaluru?",
      "Pick the closest fit — it shapes the next questions.",
    ],
    basics: [
      "Where and when?",
      "Area, dates and how many people. Skip anything you’re not sure about.",
    ],
    stay: [
      "How do you like to live?",
      "Stay type, daily budget and anything you need. All optional.",
    ],
    review: ["Your stay requirement", "Check your answers. Edit anything before sending."],
  };
  const am = amenityLists(r.amenities);
  const review: [string, StepId, [string, string][]][] = [
    [
      "Purpose",
      steps.includes("scenario") ? "scenario" : "basics",
      [
        ["Scenario", r.scenario ?? ""],
        ["Purpose", purposeLabel],
      ],
    ],
    [
      "Where & when",
      "basics",
      [
        ["Area", r.area],
        ["Landmark / workplace", r.landmark],
        ["Check-in", r.flexibleDates || !r.from ? "Flexible / not set" : r.from],
        ["Checkout", !r.flexibleDates && r.from ? addNights(r.from, r.nights) : ""],
        ["Nights", `${r.nights}${r.nights === 28 ? " (1 month)" : ""}`],
        ["Guests", String(r.guests)],
        ["Rooms / beds", r.units],
      ],
    ],
    [
      "Your stay",
      "stay",
      [
        ["Stay type", r.category],
        ["Room", r.accommodation],
        ["I am a", r.segment],
        ["Daily budget", dailyBudgetText({ ...r.budget, flexible: r.budgetFlexible })],
        ["Must have", am.must.join(", ")],
        ["Nice to have", am.nice.join(", ")],
        [
          "Deposit",
          [r.lowDeposit ? "Low deposit preferred" : "", r.maxDeposit ? `max ₹${r.maxDeposit}` : ""]
            .filter(Boolean)
            .join(", "),
        ],
        ["Name", r.name ?? ""],
      ],
    ],
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="xw-dialog max-w-[900px] gap-0 p-0" aria-describedby="xw-sub">
        <div className="xw-progress" aria-hidden="true">
          <span style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
        <div className="xw-head">
          <p className="xw-kicker">
            Step {i + 1} of {steps.length}
          </p>
          <DialogTitle asChild>
            <h2 ref={title} tabIndex={-1} className="xw-title">
              {heads[step][0]}
            </h2>
          </DialogTitle>
          <DialogDescription id="xw-sub" className="xw-sub">
            {heads[step][1]}
          </DialogDescription>
        </div>
        <div className="xw-body" ref={body}>
          {step === "scenario" && (
            <>
              <div className="xw-guide">Choose one to continue. You can change it later.</div>
              <div className="xw-cards">
                {scenarios
                  .filter((s) => s.group === "purpose")
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="xw-card"
                      aria-pressed={sc?.id === s.id}
                      onClick={() => {
                        setSc(s);
                        setR((prev) => applyScenario(prev, s));
                        setI(1);
                      }}
                    >
                      <Icon name={s.icon} />
                      <span>
                        <strong>{s.title}</strong>
                        <small>{s.helper}</small>
                      </span>
                      <ArrowRight aria-hidden className="xw-arrow" />
                    </button>
                  ))}
              </div>
            </>
          )}
          {step === "basics" && (
            <div className="xw-fields">
              {sc && (
                <div className="xw-guide">
                  <strong>{sc.title}.</strong> {sc.helper}
                </div>
              )}
              {cond && cond.target === "landmark" && (
                <label className="field-label">
                  {cond.label}
                  <Input
                    maxLength={80}
                    value={r.landmark}
                    onChange={(e) => set({ landmark: e.target.value })}
                  />
                  <span className="fine-print">{cond.hint}</span>
                </label>
              )}
              <label className="field-label">
                Area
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
              {!(cond && cond.target === "landmark") && (
                <label className="field-label">
                  Office, college or landmark (optional)
                  <Input
                    maxLength={80}
                    value={r.landmark}
                    onChange={(e) => set({ landmark: e.target.value })}
                  />
                </label>
              )}
              <div className="xw-row">
                <label className="field-label">
                  Arrival date
                  <Input
                    type="date"
                    min={iso(new Date())}
                    disabled={r.flexibleDates}
                    value={r.from}
                    onChange={(e) => set({ from: e.target.value })}
                  />
                </label>
                <label className="field-label">
                  {cond?.target === "guests" ? cond.label : "Guests"}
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
                </label>
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={r.flexibleDates}
                  onChange={(e) => set({ flexibleDates: e.target.checked, from: "" })}
                />
                My dates are flexible
              </label>
              {err("from")}
              {err("guests")}
              <label className="field-label">
                Nights ({stayConfig.minimumNights}–{stayConfig.maximumNights}, inclusive)
                <Input
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={28}
                  step={1}
                  value={Number.isFinite(r.nights) ? r.nights : ""}
                  onChange={(e) =>
                    set({ nights: e.target.value === "" ? NaN : Number(e.target.value) })
                  }
                />
              </label>
              <div className="xw-chips" aria-label="Duration presets">
                {stayConfig.presets.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className="xw-chip"
                    aria-pressed={r.nights === n}
                    onClick={() => set({ nights: n })}
                  >
                    {n === 28 ? "1 month (28)" : `${n} nights`}
                  </button>
                ))}
              </div>
              {err("nights")}
              {r.from && !r.flexibleDates && Number.isInteger(r.nights) && (
                <p className="fine-print">Checkout {addNights(r.from, r.nights)}</p>
              )}
              {cond?.target === "units" && (
                <label className="field-label">
                  {cond.label}
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={r.units}
                    onChange={(e) => set({ units: e.target.value })}
                  />
                </label>
              )}
              {err("units")}
            </div>
          )}
          {step === "stay" && (
            <div className="xw-fields">
              <fieldset>
                <legend className="field-label">Stay type</legend>
                <div className="xw-chips">
                  {stayCategories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="xw-chip"
                      aria-pressed={r.category === c}
                      onClick={() => set({ category: r.category === c ? "" : c })}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="field-label">Accommodation</legend>
                <div className="xw-chips">
                  {[...accommodationTypes, familyFriendly].map((c) => {
                    const on =
                      c === familyFriendly ? r.essentials.includes(c) : r.accommodation === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        className="xw-chip"
                        aria-pressed={on}
                        onClick={() =>
                          c === familyFriendly
                            ? set({
                                essentials: on
                                  ? r.essentials.filter((x) => x !== c)
                                  : [...r.essentials, c],
                              })
                            : set({ accommodation: on ? "" : c })
                        }
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <label className="field-label">
                I am a (optional)
                <select value={r.segment} onChange={(e) => set({ segment: e.target.value })}>
                  <option value="">Prefer not to say</option>
                  {segments.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <BudgetFields
                idPrefix="xw-budget"
                value={r.budget}
                nights={Number.isInteger(r.nights) ? r.nights : undefined}
                onChange={(budget) => set({ budget })}
                showTotal={false}
                showError={tried}
              />
              {err("budget")}
              <fieldset>
                <legend className="field-label">
                  Amenities (tap: must have → nice to have → clear)
                </legend>
                <div className="xw-chips">
                  {allAmenities.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="xw-chip"
                      data-priority={r.amenities[a.id] ?? "none"}
                      aria-pressed={Boolean(r.amenities[a.id])}
                      onClick={() => set({ amenities: cycleAmenity(r.amenities, a.id) })}
                    >
                      {a.label}
                      {r.amenities[a.id] === "must"
                        ? " · must"
                        : r.amenities[a.id] === "nice"
                          ? " · nice"
                          : ""}
                    </button>
                  ))}
                </div>
                <p className="fine-print">
                  Available at selected properties — confirmed per property.
                </p>
              </fieldset>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={r.lowDeposit}
                  onChange={(e) => set({ lowDeposit: e.target.checked })}
                />
                I’d prefer low-deposit options
              </label>
              <div className="xw-row">
                <label className="field-label">
                  Max refundable deposit (₹, optional)
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={r.maxDeposit}
                    onChange={(e) => set({ maxDeposit: e.target.value })}
                  />
                </label>
                <label className="field-label">
                  Your name (optional)
                  <Input
                    maxLength={60}
                    autoComplete="given-name"
                    value={r.name ?? ""}
                    onChange={(e) => set({ name: e.target.value })}
                  />
                </label>
              </div>
              {err("deposit")}
              <p className="fine-print">
                Your name is only included in the WhatsApp message you choose to send. No phone
                number needed.
              </p>
            </div>
          )}
          {step === "review" && (
            <div className="xw-review">
              {review.map(([h, target, rows]) => (
                <section key={h} className="xw-summary">
                  <div className="xw-summary-head">
                    <h3>{h}</h3>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => goTo(target)}
                      aria-label={`Edit ${h}`}
                    >
                      <Pencil />
                      Edit
                    </Button>
                  </div>
                  <dl>
                    {rows
                      .filter(([, v]) => v && v.trim())
                      .map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                  </dl>
                  {rows.every(([, v]) => !v || !v.trim()) && <p className="fine-print">Skipped</p>}
                </section>
              ))}
              <div className="xw-guide">
                Next: the Gharpayy team reads your message and confirms a property, the complete
                price, any deposit and availability with you. Nothing is booked or confirmed until
                then.
              </div>
              {Object.keys(errors).length ? (
                <p className="validation-error" role="alert">
                  {Object.values(errors)[0]}
                </p>
              ) : null}
              <a
                className="xw-send"
                href={Object.keys(errors).length ? "#" : url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (Object.keys(errors).length) {
                    e.preventDefault();
                    return;
                  }
                  markFunnel("whatsapp_click");
                }}
              >
                <MessageCircle aria-hidden />
                SEND MY REQUIREMENT ON WHATSAPP
              </a>
              <p className="fine-print text-center">
                Opens WhatsApp with your message written out. Nothing is sent until you press send
                there.
              </p>
            </div>
          )}
        </div>
        <div className="xw-foot">
          <Button type="button" variant="ghost" onClick={back} disabled={i === 0}>
            <ArrowLeft />
            Back
          </Button>
          <a
            className="xw-skip"
            href={buildChatUrl(variant, utm)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Skip all &amp; chat
          </a>
          {step !== "review" && step !== "scenario" && (
            <Button type="button" onClick={next}>
              Continue
              <ArrowRight />
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Trigger that owns its own wizard instance. */
export function RequestWizardButton({
  variant,
  utm,
  scenarioId,
  initial,
  children,
  className,
  buttonVariant = "default",
}: {
  variant: VariantId;
  utm?: Utm;
  scenarioId?: string | undefined;
  initial?: Partial<Requirement>;
  children: React.ReactNode;
  className?: string;
  buttonVariant?: "default" | "outline" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(0);
  return (
    <>
      <Button
        type="button"
        variant={buttonVariant}
        className={className}
        onClick={() => {
          setN((x) => x + 1);
          setOpen(true);
        }}
      >
        {children}
      </Button>
      {open && (
        <XploreRequestWizard
          key={n}
          open={open}
          onOpenChange={setOpen}
          variant={variant}
          {...(utm ? { utm } : {})}
          {...(scenarioId ? { scenarioId } : {})}
          {...(initial ? { initial } : {})}
        />
      )}
    </>
  );
}
/** Scenario card that opens the wizard preselected (no external navigation). */
export function ScenarioCard({
  scenario,
  variant,
  utm,
  onOpen,
}: {
  scenario: Scenario;
  variant: VariantId;
  utm?: Utm;
  onOpen: (id: string) => void;
}) {
  void variant;
  void utm;
  return (
    <button type="button" className="xw-card" onClick={() => onOpen(scenario.id)}>
      <Icon name={scenario.icon} />
      <span>
        <strong>{scenario.title}</strong>
        <small>{scenario.helper}</small>
      </span>
      <ArrowRight aria-hidden className="xw-arrow" />
    </button>
  );
}
