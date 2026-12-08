import {
  type Utm,
  Shell,
  SkipChat,
  Trust,
} from "@/features/stay-request/components/campaign-shell";
import { CompactForm } from "@/features/stay-request/components/compact-form";
import { RequestIcon } from "@/features/stay-request/components/request-icon";
import { RequestWizardButton } from "@/features/stay-request/components/request-wizard";
import { amenityGroups } from "@/features/stay-request/domain/amenities";
import { purposeIntents } from "@/features/stay-request/domain/variants";
import { ArrowRight } from "lucide-react";
import { useRef, useState } from "react";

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
                  return (
                    <li key={a.id}>
                      <RequestIcon name={a.icon} />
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
