import { Button } from "@/components/ui/button";
import {
  type VariantId,
  buildChatUrl,
  externalChatAttributes,
} from "@/features/stay-request/domain/variants";
import { markFunnel } from "@/features/stay-request/services/funnel";
import { CalendarRange, HeartHandshake, MessageCircle, Sofa, Wallet } from "lucide-react";

export type Utm = Record<string, string>;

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
      <a
        href={buildChatUrl(variant, utm)}
        {...externalChatAttributes}
        onClick={() => markFunnel("whatsapp_click")}
      >
        <MessageCircle />
        {label}
      </a>
    </Button>
  );
}

export function Shell({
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

export const Trust = () => (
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

export const confirmNote =
  "Amenities and low-deposit options are available at selected properties and confirmed with you in writing.";
