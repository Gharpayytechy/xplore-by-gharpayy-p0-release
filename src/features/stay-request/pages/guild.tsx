import { Button } from "@/components/ui/button";
import { type Utm, Shell, confirmNote } from "@/features/stay-request/components/campaign-shell";
import { XploreRequestWizard } from "@/features/stay-request/components/request-wizard";
import { ScenarioCard } from "@/features/stay-request/components/scenario-card";
import { scenarios } from "@/features/stay-request/domain/wizard-scenarios";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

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
              <ScenarioCard key={x.id} scenario={x} onOpen={openWith} />
            ))}
        </div>
        <h2 className="sh-sub">Or start with what you need</h2>
        <div className="xw-cards xw-cards-page">
          {scenarios
            .filter((x) => x.group === "availability")
            .map((x) => (
              <ScenarioCard key={x.id} scenario={x} onOpen={openWith} />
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
