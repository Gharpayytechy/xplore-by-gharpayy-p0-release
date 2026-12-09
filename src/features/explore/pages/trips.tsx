import { usePublishedProperties } from "@/features/explore/data/live-catalogue";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SupportDialog } from "@/features/explore/components/explore-shell";
import { EmptyState } from "@/features/explore/components/shared";
import { PropertyPhoto } from "@/features/explore/components/stay-card";
import { type DemoTrip, contactLink, searchDefaults } from "@/features/explore/domain/inventory";
import { useDemo } from "@/features/explore/state/demo-state";
import { dateError, nights } from "@/lib/stay-dates";
import { Link } from "@tanstack/react-router";
import { ArrowRight, CalendarDays, MessageCircle } from "lucide-react";
import { useState } from "react";

export function TripsPage() {
  const { properties } = usePublishedProperties();
  const { state, ready, extend, reset } = useDemo();
  const [support, setSupport] = useState(false);
  const [extension, setExtension] = useState<DemoTrip | null>(null);
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  return (
    <section className="page-width account-page">
      <div className="section-heading">
        <div>
          <span className="eyebrow">YOUR BENGALURU CHAPTERS</span>
          <h1>My trips.</h1>
          <p>Local plans · Request not sent · no reservations</p>
        </div>
        <Button variant="outline" asChild>
          <a
            href={contactLink(undefined, undefined, "Support for my stay plans")}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle />
            Contact & help
          </a>
        </Button>
      </div>
      {!ready ? (
        <p role="status">Loading your plans…</p>
      ) : !state.trips.length ? (
        <EmptyState
          title="A new chapter awaits"
          text="Explore a stay, propose your dates and save a local plan. Send your enquiry separately through official Gharpayy contact."
        >
          <Button asChild>
            <Link to="/explore">
              Find your stay <ArrowRight />
            </Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="trip-list">
          {state.trips.map((t) => {
            const p = properties.find((p) => p.id === t.stayId);
            if (!p) return null;
            const search = {
              ...searchDefaults,
              from: t.from,
              to: t.extensionTo || t.to,
              guests: t.guests,
              room: t.room ?? "",
              budget: t.budget ?? "",
              purpose: t.purpose ?? "",
            };
            return (
              <article key={t.id} className="trip-row">
                <PropertyPhoto stay={p} />
                <div>
                  <span className="eyebrow">Request not sent</span>
                  <h2>{p.name}</h2>
                  <p>
                    {t.from} → {t.to} · {nights(t.from, t.to)} proposed nights · {t.guests} guest(s)
                  </p>
                  <p className="fine-print">
                    {t.mode}
                    {t.funding && ` · ${t.funding}, subject to approval`}
                    {t.extensionTo && ` · Proposed extension to ${t.extensionTo}`}
                  </p>
                </div>
                <div className="trip-actions">
                  <Button asChild>
                    <a
                      href={contactLink(p, search, t.mode, t.funding, t.allowance)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Continue on WhatsApp <ArrowRight />
                    </a>
                  </Button>
                  <Button variant="outline" asChild>
                    <Link to="/explore/stay/$id" params={{ id: p.id }} search={search}>
                      View stay
                    </Link>
                  </Button>
                  {t.mode === "Stay request" && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setExtension(t);
                        setTo("");
                        setError("");
                      }}
                    >
                      <CalendarDays />
                      Plan extension
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {state.trips.length > 0 && (
        <Button variant="link" className="mt-6" onClick={() => setResetOpen(true)}>
          Clear local selections
        </Button>
      )}
      <SupportDialog open={support} onOpenChange={setSupport} />
      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Clear local plans?</DialogTitle>
            <DialogDescription>
              This removes saved stays, comparisons and unsent plans from this browser only.
            </DialogDescription>
          </DialogHeader>
          <Button
            variant="destructive"
            onClick={() => {
              reset();
              setResetOpen(false);
            }}
          >
            Clear local data
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(extension)}
        onOpenChange={(v) => {
          if (!v) setExtension(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>A little more time?</DialogTitle>
            <DialogDescription>
              Proposed extra dates only. Availability, a new quote and approval are required.
              Request not sent.
            </DialogDescription>
          </DialogHeader>
          <label className="field-label">
            Proposed new check-out
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          {error && (
            <p role="alert" className="validation-error">
              {error}
            </p>
          )}
          <Button
            onClick={() => {
              if (!extension) return;
              const invalid = dateError(extension.from, to);
              if (!to || invalid) {
                setError(invalid || "Choose a new check-out date.");
                return;
              }
              extend(extension.id, to);
              setExtension(null);
            }}
          >
            Save extension to local plan
          </Button>
        </DialogContent>
      </Dialog>
    </section>
  );
}
