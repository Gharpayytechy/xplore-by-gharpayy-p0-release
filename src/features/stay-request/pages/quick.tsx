import {
  type Utm,
  Shell,
  Trust,
  confirmNote,
} from "@/features/stay-request/components/campaign-shell";
import { CompactForm } from "@/features/stay-request/components/compact-form";
import { RequestWizardButton } from "@/features/stay-request/components/request-wizard";
import { ArrowRight } from "lucide-react";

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
