import { Button } from "@/components/ui/button";
import { type Stay, money } from "@/features/explore/domain/inventory";
import { CalendarDays, Minus, Plus, ShieldCheck, X } from "lucide-react";

export function PriceBreakdown({ stay, count }: { stay: Stay; count: number }) {
  return (
    <div className="price-breakdown">
      {stay.monthlyBand && (
        <div>
          <span>{stay.monthlyTier} monthly PG tier</span>
          <span>
            {money(stay.monthlyBand[0])}–{money(stay.monthlyBand[1])}
          </span>
        </div>
      )}
      <div>
        <span>{count > 0 ? `${count}-night xplore quote` : "Exact xplore quote"}</span>
        <span>Confirm with Gharpayy</span>
      </div>
      <div>
        <span>Deposit & inclusions</span>
        <span>Confirm with Gharpayy</span>
      </div>
      <p className="fine-print">
        {stay.publishedStayMonths
          ? "The public location page advertises 1–12 month stays. Shorter stays are proposed requests, not confirmed options."
          : "Room options, duration and pricing need confirmation with Gharpayy."}{" "}
        Monthly PG guidance is not converted into nightly pricing. Rates and availability confirmed
        for your dates.
      </p>
      <p className="fine-print">
        <a
          href={stay.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline"
        >
          Official Gharpayy source
        </a>{" "}
        · Retrieved {stay.retrievedAt}
      </p>
    </div>
  );
}

export function GuestSelector({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="guest-stepper">
      <span>
        Guests <small>Room capacity to confirm</small>
      </span>
      <Button
        variant="outline"
        size="icon"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
        aria-label="Remove guest"
      >
        <Minus />
      </Button>
      <strong aria-live="polite">{value}</strong>
      <Button
        variant="outline"
        size="icon"
        disabled={value >= 6}
        onClick={() => onChange(value + 1)}
        aria-label="Add guest"
      >
        <Plus />
      </Button>
    </div>
  );
}

export function Terms({ minimum = 5 }: { minimum?: number }) {
  return (
    <div className="terms-grid">
      <div>
        <h3>
          <CalendarDays />
          Dates & duration
        </h3>
        <p>
          xplore requests start at {minimum} nights. This is a planning minimum, not a guarantee of
          short-stay availability. Arrival and departure times need confirmation.
        </p>
      </div>
      <div>
        <h3>
          <ShieldCheck />
          Room suitability
        </h3>
        <p>
          Confirm occupancy, private/shared room, guest policies and your required amenities before
          committing.
        </p>
      </div>
      <div>
        <h3>
          <X />
          Deposit & cancellation
        </h3>
        <p>
          Ask for the exact quote, deposit, refund and cancellation terms in writing. No universal
          policy or payment is offered here.
        </p>
      </div>
      <div>
        <h3>
          <CalendarDays />
          Extensions
        </h3>
        <p>
          Extra nights need a fresh availability check, quote and approval. Your local plan is not a
          reservation.
        </p>
      </div>
    </div>
  );
}
