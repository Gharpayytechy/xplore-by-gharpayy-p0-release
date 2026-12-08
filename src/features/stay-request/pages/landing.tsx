import { Button } from "@/components/ui/button";
import { officialContactNumber, officialContactUrl } from "@/config/public-handoffs";
import { RequestIcon } from "@/features/stay-request/components/request-icon";
import { RequestWizardButton } from "@/features/stay-request/components/request-wizard";
import { RequirementForm } from "@/features/stay-request/components/requirement-form";
import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  amenityGroups,
  amenitySourceLabel,
  cycleAmenity,
} from "@/features/stay-request/domain/amenities";
import {
  type Requirement,
  accommodationTypes,
  blankRequirement,
  stayCategories,
} from "@/features/stay-request/domain/requirement";
import { markFunnel } from "@/features/stay-request/services/funnel";
import {
  ArrowRight,
  CalendarRange,
  Check,
  HeartHandshake,
  ShieldCheck,
  Sofa,
  Wallet,
} from "lucide-react";
import { useRef, useState } from "react";

export function StayRequestPage({
  utm,
  initialArea = "",
  initialPurpose = "",
}: {
  utm: Record<string, string>;
  initialArea?: string;
  initialPurpose?: string;
}) {
  const [r, setR] = useState<Requirement>(() => ({
    ...blankRequirement(),
    area: initialArea,
    purpose: requestPurposes.some((p) => p.slug === initialPurpose) ? initialPurpose : "",
    nights: 14,
  }));
  const started = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (next: Partial<Requirement>) => {
    if (!started.current) {
      started.current = true;
      markFunnel("form_start");
    }
    setR({ ...r, ...next });
  };
  const scrollToForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(
      () =>
        formRef.current
          ?.querySelector<HTMLElement>('[data-field="area"]')
          ?.focus({ preventScroll: true }),
      400,
    );
  };
  return (
    <div className="sr-page">
      <div className="sr-strip page-width">
        <span>Furnished stays for 5–28 nights · Bengaluru</span>
        <a href={officialContactUrl} target="_blank" rel="noreferrer">
          WhatsApp {officialContactNumber.replace("+91", "+91 ").replace(/(\d{5})(\d{5})/, "$1 $2")}
        </a>
      </div>
      <header className="sr-header page-width">
        <a href="/stay-request" className="wordmark" aria-label="myg by Gharpayy">
          myg<small>BY GHARPAYY</small>
        </a>
        <nav aria-label="Help">
          <a href="#how">How it works</a>
        </nav>
      </header>
      <main>
        <section className="sr-hero page-width">
          <div className="sr-hero-copy">
            <span className="hero-kicker">BENGALURU · 5–28 NIGHTS</span>
            <h1>
              A place to stay. <em>Whatever brings you to Bengaluru.</em>
            </h1>
            <p>
              Furnished stays for 5–28 nights. Tell us what you need. We’ll help you find the right
              fit.
            </p>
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
            <div className="sr-guided">
              <RequestWizardButton variant="stay-request" utm={utm} buttonVariant="secondary">
                Prefer a guided request?
              </RequestWizardButton>
            </div>
            <ul className="sr-points">
              <li>
                <Check />
                No login, no payment
              </li>
              <li>
                <Check />
                Options curated by the Gharpayy team
              </li>
              <li>
                <Check />
                Availability and complete price confirmed with you
              </li>
            </ul>
          </div>
          <RequirementForm r={r} set={set} formRef={formRef} utm={utm} />
        </section>
        <section className="page-width sr-section" aria-labelledby="who">
          <span className="eyebrow">WHO IT’S FOR</span>
          <h2 id="who">Whatever the reason, there’s a stay for it.</h2>
          <ul className="sr-chips">
            {requestPurposes
              .filter((p) => p.slug !== "other")
              .map((p) => (
                <li key={p.slug}>
                  <button
                    type="button"
                    onClick={() => {
                      set({ purpose: p.slug });
                      scrollToForm();
                    }}
                  >
                    {p.label}
                  </button>
                </li>
              ))}
          </ul>
        </section>
        <section className="page-width sr-section sr-deposit" aria-labelledby="deposit-h">
          <span className="eyebrow">LOW-DEPOSIT OPTIONS</span>
          <h2 id="deposit-h">Move in with less. Live with more.</h2>
          <div className="sr-deposit-grid">
            <p>
              Moving for a few weeks shouldn’t mean locking up a big deposit. Tell us you’d prefer a
              low deposit — and the most you’re comfortable with — and the team will look for
              options that fit.
            </p>
            <ul>
              <li>
                <Check />
                Low-deposit options are available at selected properties, depending on the property
                and your dates.
              </li>
              <li>
                <Check />
                Any deposit amount is stated in your written quote before you decide — we don’t
                promise a fixed or zero deposit.
              </li>
              <li>
                <Check />
                Refund terms for any refundable deposit are confirmed with you separately, in
                writing.
              </li>
            </ul>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                set({ lowDeposit: true });
                scrollToForm();
              }}
            >
              Ask for low-deposit options <ArrowRight />
            </Button>
          </div>
        </section>
        <section className="page-width sr-section" id="amenities" aria-labelledby="amenities-h">
          <span className="eyebrow">AMENITIES</span>
          <h2 id="amenities-h">Everything you need for everyday life.</h2>
          <p className="sr-lede">
            Tap what matters to you: once for <strong>Must have</strong>, again for{" "}
            <strong>Nice to have</strong>, again to clear. These are your preferences — what each
            property actually includes is confirmed with you before you book.
          </p>
          <div className="sr-amenities">
            {amenityGroups.map((g) => (
              <div key={g.id} className="sr-amenity-group">
                <h3>{g.title}</h3>
                <ul>
                  {g.items.map((a) => {
                    const pr = r.amenities[a.id];
                    return (
                      <li key={a.id}>
                        <button
                          type="button"
                          className="sr-amenity"
                          data-priority={pr ?? "none"}
                          aria-pressed={Boolean(pr)}
                          aria-label={`${a.label}${pr === "must" ? ", must have" : pr === "nice" ? ", nice to have" : ""}`}
                          onClick={() => set({ amenities: cycleAmenity(r.amenities, a.id) })}
                        >
                          <RequestIcon name={a.icon} />
                          <span className="sr-amenity-text">
                            <strong>{a.label}</strong>
                            <span>{a.benefit}</span>
                            <small>{amenitySourceLabel(a.source)}</small>
                          </span>
                          {pr && (
                            <em className="sr-priority">
                              {pr === "must" ? "Must have" : "Nice to have"}
                            </em>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          <div className="sr-amenity-cta">
            <p className="fine-print">
              No amenity is included everywhere. Selected amenities go into your WhatsApp request so
              the team can shortlist accordingly.
            </p>
            <Button type="button" onClick={scrollToForm}>
              Find my stay <ArrowRight />
            </Button>
          </div>
        </section>
        <section className="page-width sr-section" aria-labelledby="types">
          <span className="eyebrow">TYPES OF STAY</span>
          <h2 id="types">Tell us how you like to live.</h2>
          <div className="sr-types">
            <div>
              <h3>Stay type</h3>
              <p>{stayCategories.slice(0, 3).join(" · ")}</p>
            </div>
            <div>
              <h3>Accommodation</h3>
              <p>{accommodationTypes.slice(0, 8).join(" · ")}</p>
            </div>
            <div>
              <h3>Family-friendly</h3>
              <p>
                Share it as a preference. Suitability is confirmed by the team; it is not a promise
                that one is available.
              </p>
            </div>
          </div>
        </section>
        <section className="page-width sr-section" id="how" aria-labelledby="how-h">
          <span className="eyebrow">HOW IT WORKS</span>
          <h2 id="how-h">Three simple steps.</h2>
          <ol className="sr-steps">
            <li>
              <strong>1</strong>
              <h3>Tell us your needs</h3>
              <p>Area, dates, guests, purpose and budget — a minute or two.</p>
            </li>
            <li>
              <strong>2</strong>
              <h3>Our team curates options</h3>
              <p>People, not an algorithm, shortlist stays that could fit.</p>
            </li>
            <li>
              <strong>3</strong>
              <h3>Confirm availability and quote</h3>
              <p>You get the complete price and terms before deciding anything.</p>
            </li>
          </ol>
        </section>
        <section className="page-width sr-section sr-privacy" id="privacy">
          <ShieldCheck />
          <div>
            <h2>Your details stay with you.</h2>
            <p>
              This page doesn’t ask for your name, phone or login, and keeps nothing about you in
              its address. Your request only reaches Gharpayy if you send it from WhatsApp yourself.
              Budgets are preferences, not quotes; availability and prices are always confirmed by
              the team.
            </p>
          </div>
        </section>
      </main>
      <footer className="page-width sr-footer">
        <span>xplore by Gharpayy · Bengaluru</span>
        <a href="#privacy">Privacy</a>
      </footer>
      <div className="sr-sticky">
        <Button size="lg" className="w-full" onClick={scrollToForm}>
          Find my stay <ArrowRight />
        </Button>
      </div>
    </div>
  );
}
