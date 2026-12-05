import { useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  MessageCircle,
  icons,
  Wallet,
  Sofa,
  CalendarRange,
  HeartHandshake,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addNights, iso, localityGuide, stayConfig } from "@/features/explore/inventory";
import { BudgetFields } from "@/features/explore/budget-fields";
import { amenityGroups, amenityLists, cycleAmenity } from "@/features/explore/amenities";
import {
  accommodationTypes,
  blankRequirement,
  buildRequirementUrl,
  markFunnel,
  optionalRequirementErrors,
  stayCategories,
  type Requirement,
} from "./requirement";
import { requestPurposes } from "./landing";
import {
  allIntents,
  buildChatUrl,
  purposeIntents,
  stayHereVariants,
  type VariantId,
} from "./variants";
import { RequestWizardButton, ScenarioCard, XploreRequestWizard } from "./request-wizard";
import { scenarios } from "./wizard-scenarios";

type Utm = Record<string, string>;
const ext = { target: "_blank", rel: "noopener noreferrer" } as const;

export function SkipChat({
  variant,
  utm,
  className = "",
  label = "Skip & chat on WhatsApp",
}: {
  variant: VariantId;
  utm: Utm;
  className?: string;
  label?: string;
}) {
  return (
    <Button asChild variant="secondary" className={`sh-skip ${className}`}>
      <a href={buildChatUrl(variant, utm)} {...ext} onClick={() => markFunnel("whatsapp_click")}>
        <MessageCircle />
        {label}
      </a>
    </Button>
  );
}
function Shell({
  variant,
  utm,
  children,
  skipLabel,
}: {
  variant: VariantId;
  utm: Utm;
  children: React.ReactNode;
  skipLabel?: string;
}) {
  return (
    <div className="sr-page sh-page" data-variant={variant}>
      <header className="sh-header">
        <div className="page-width sh-header-inner">
          <span className="wordmark" aria-label="xplore by Gharpayy">
            xplore<small>BY GHARPAYY</small>
          </span>
          <SkipChat variant={variant} utm={utm} {...(skipLabel ? { label: skipLabel } : {})} />
        </div>
      </header>
      <main>{children}</main>
      <footer className="page-width sr-footer">
        <span>xplore by Gharpayy · Bengaluru</span>
        <span>Opens WhatsApp only when you tap. Nothing is sent until you press send there.</span>
      </footer>
    </div>
  );
}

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
            {...ext}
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
function NightsField({ r, set }: { r: Requirement; set: (n: Partial<Requirement>) => void }) {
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
const Trust = () => (
  <ul className="sr-trust" aria-label="What xplore offers">
    <li>
      <Wallet />
      Low-deposit options
    </li>
    <li>
      <Sofa />
      Furnished stays
    </li>
    <li>
      <CalendarRange />
      5–28 nights
    </li>
    <li>
      <HeartHandshake />
      Personalised assistance
    </li>
  </ul>
);
const confirmNote =
  "Amenities and low-deposit options are available at selected properties and confirmed with you in writing.";

export function QuickPage({ utm }: { utm: Utm }) {
  return (
    <Shell variant="quick" utm={utm}>
      <section className="page-width sh-hero sh-quick">
        <div>
          <span className="hero-kicker">BENGALURU · 5–28 NIGHTS</span>
          <h1>
            Need a furnished stay? <em>Tell us in 30 seconds.</em>
          </h1>
          <Trust />
        </div>
        <CompactForm variant="quick" utm={utm} title="Quick request" sticky />
        <div>
          <RequestWizardButton variant="quick" utm={utm} buttonVariant="outline">
            Prefer a guided request? <ArrowRight />
          </RequestWizardButton>
        </div>
        <p className="fine-print">{confirmNote}</p>
      </section>
    </Shell>
  );
}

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
                  {...ext}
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

export function LifestylePage({ utm }: { utm: Utm }) {
  const [purpose, setPurpose] = useState("");
  const formRef = useRef<HTMLDivElement>(null);
  return (
    <Shell variant="lifestyle" utm={utm}>
      <section className="page-width sh-hero sh-lifestyle">
        <div>
          <span className="hero-kicker">FURNISHED LIVING · BENGALURU</span>
          <h1>
            Settle in fast. <em>Live well for 5–28 nights.</em>
          </h1>
          <p>
            Furnished stays shortlisted by people who know the city — for work, study, family or a
            fresh start.
          </p>
          <Trust />
        </div>
        <div ref={formRef}>
          <CompactForm
            key={purpose}
            variant="lifestyle"
            utm={utm}
            purposeSlug={purpose}
            title="Find my stay"
            withDetails
          />
        </div>
      </section>
      <section className="page-width sr-section">
        <span className="eyebrow">LOW-DEPOSIT OPTIONS</span>
        <h2>Move in with less. Live with more.</h2>
        <p className="sr-lede">
          Low-deposit options are available at selected properties, depending on property and dates.
          Any deposit is stated in your written quote; refundable terms are confirmed separately. No
          fixed or zero deposit is promised.
        </p>
      </section>
      <section className="page-width sr-section">
        <span className="eyebrow">EVERYDAY COMFORT</span>
        <h2>The things that make a stay feel like home.</h2>
        <div className="sh-benefits">
          {amenityGroups.map((g) => (
            <div key={g.id}>
              <h3>{g.title}</h3>
              <ul>
                {g.items.map((a) => {
                  const I = icons[a.icon as keyof typeof icons];
                  return (
                    <li key={a.id}>
                      {I && <I aria-hidden />}
                      {a.label}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        <p className="fine-print">Available at selected properties — tell us what you need.</p>
      </section>
      <section className="page-width sr-section">
        <span className="eyebrow">WHO IT’S FOR</span>
        <h2>Whatever brings you here.</h2>
        <ul className="sr-chips">
          {purposeIntents.map((i) => (
            <li key={i.id}>
              <button
                type="button"
                aria-pressed={purpose === i.purpose}
                onClick={() => {
                  setPurpose(i.purpose ?? "");
                  formRef.current?.scrollIntoView({ behavior: "smooth" });
                }}
              >
                {i.label}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="page-width sr-section">
        <h2>Prefer a guided request, or to just talk?</h2>
        <div className="flex flex-wrap gap-2">
          <RequestWizardButton variant="lifestyle" utm={utm}>
            Plan my stay step by step <ArrowRight />
          </RequestWizardButton>
          <SkipChat variant="lifestyle" utm={utm} />
        </div>
      </section>
    </Shell>
  );
}

export function GuildPage({ utm }: { utm: Utm }) {
  const [open, setOpen] = useState<{ id?: string; n: number } | null>(null);
  const openWith = (id?: string) => setOpen((o) => ({ ...(id ? { id } : {}), n: (o?.n ?? 0) + 1 }));
  return (
    <Shell variant="guild" utm={utm} skipLabel="Skip & chat directly">
      <section className="page-width sh-hero sh-guild">
        <span className="hero-kicker">TELL US · A REAL PERSON REPLIES ON WHATSAPP</span>
        <h1>What brings you to Bengaluru?</h1>
        <p>
          Pick what fits. Answer a few quick questions — all optional — then send your requirement
          on WhatsApp yourself.
        </p>
        <div>
          <Button type="button" size="lg" onClick={() => openWith()}>
            Start my request <ArrowRight />
          </Button>
        </div>
        <h2 className="sh-sub">Your reason for staying</h2>
        <div className="xw-cards xw-cards-page">
          {scenarios
            .filter((x) => x.group === "purpose")
            .map((x) => (
              <ScenarioCard key={x.id} scenario={x} variant="guild" utm={utm} onOpen={openWith} />
            ))}
        </div>
        <h2 className="sh-sub">Or start with what you need</h2>
        <div className="xw-cards xw-cards-page">
          {scenarios
            .filter((x) => x.group === "availability")
            .map((x) => (
              <ScenarioCard key={x.id} scenario={x} variant="guild" utm={utm} onOpen={openWith} />
            ))}
        </div>
        <p className="fine-print">{confirmNote}</p>
      </section>
      {open && (
        <XploreRequestWizard
          key={open.n}
          open
          onOpenChange={(o) => {
            if (!o) setOpen(null);
          }}
          variant="guild"
          utm={utm}
          {...(open.id ? { scenarioId: open.id } : {})}
        />
      )}
    </Shell>
  );
}

export function StayHereHub() {
  return (
    <div className="sr-page">
      <main className="page-width sh-hub">
        <span className="hero-kicker">CAMPAIGN VARIANTS</span>
        <h1>Stay Here landing versions</h1>
        <ul className="sh-hub-list">
          <li>
            <Link to="/stay-request">
              <strong>Original</strong>
              <span>/stay-request — full requirement form</span>
            </Link>
          </li>
          {stayHereVariants.map((v) => (
            <li key={v.id}>
              <Link to={v.path}>
                <strong>{v.name}</strong>
                <span>
                  {v.path} — {v.summary}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="fine-print">
          <Check aria-hidden /> All versions are listing-free and open WhatsApp only when tapped.
        </p>
      </main>
    </div>
  );
}
// Shared by campaign navigation and tests; intentionally exported beside the pages.
// eslint-disable-next-line react-refresh/only-export-components
export { allIntents };
