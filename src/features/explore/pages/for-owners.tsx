import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { buildWhatsAppUrl, localities, propertyTypes } from "@/features/explore/domain/inventory";
import { ArrowRight, CalendarDays, FileCheck2 } from "lucide-react";
import { useState } from "react";

export function OwnersPage() {
  const [locality, setLocality] = useState("Koramangala");
  const [type, setType] = useState("Private");
  const [capacity, setCapacity] = useState(1);
  const [outline, setOutline] = useState(false);
  const href = buildWhatsAppUrl({
    area: locality,
    room: type,
    guests: capacity,
    journey: "Owner listing enquiry",
  });
  return (
    <section className="page-width account-page">
      <span className="eyebrow">YOUR SPACE. YOUR TERMS.</span>
      <h1>Longer stays, thoughtfully hosted.</h1>
      <p className="muted-copy">
        Prepare a local property outline, then discuss it directly with Gharpayy.
      </p>
      <div className="owner-layout">
        <div>
          <h2>Clarity makes a better stay.</h2>
          <div className="owner-principles">
            <FileCheck2 />
            <h3>An outline, not a listing</h3>
            <p>
              No ownership verification, listing acceptance, income or occupancy guarantee is
              implied.
            </p>
            <CalendarDays />
            <h3>Agree terms in writing</h3>
            <p>
              Rates, availability, guest policies and any listing arrangement need direct agreement.
              No address or owner contact is collected here.
            </p>
          </div>
        </div>
        <div className="framed-tool">
          <h2>Property outline</h2>
          <label className="field-label">
            Locality
            <select
              value={locality}
              onChange={(e) => {
                setLocality(e.target.value);
                setOutline(false);
              }}
            >
              {localities.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Proposed room option
            <select value={type} onChange={(e) => setType(e.target.value)}>
              {propertyTypes.slice(1).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Proposed guest capacity
            <Input
              type="number"
              min="1"
              max="6"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
            />
          </label>
          {outline && (!Number.isInteger(capacity) || capacity < 1 || capacity > 6) && (
            <p className="validation-error" role="alert">
              Choose a whole-number capacity from 1 to 6.
            </p>
          )}
          <Button asChild className="w-full">
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                setOutline(true);
                if (!Number.isInteger(capacity) || capacity < 1 || capacity > 6) e.preventDefault();
              }}
            >
              Discuss with Gharpayy <ArrowRight />
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
