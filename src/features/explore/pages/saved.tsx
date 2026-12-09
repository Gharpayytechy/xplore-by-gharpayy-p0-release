import { usePublishedProperties } from "@/features/explore/data/live-catalogue";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/features/explore/components/shared";
import { StayCard } from "@/features/explore/components/stay-card";
import { money } from "@/features/explore/domain/inventory";
import { useDemo } from "@/features/explore/state/demo-state";
import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, ArrowRight } from "lucide-react";

export function SavedPage() {
  const { properties, isPending, isError } = usePublishedProperties();
  const { state, ready, toggleCompare } = useDemo();
  const saved = properties.filter((s) => state.saved.includes(s.id));
  const compared = properties.filter((s) => state.compare.includes(s.id));
  if (isPending)
    return (
      <p className="page-width" role="status">
        Loading properties…
      </p>
    );
  if (isError)
    return (
      <p className="page-width" role="alert">
        The property catalogue is unavailable.
      </p>
    );
  return (
    <section className="page-width account-page">
      <span className="eyebrow">MAKE YOURSELF A SHORTLIST</span>
      <h1>Your saved spaces.</h1>
      <p className="muted-copy">A little closer to finding your home away from home.</p>
      {!ready ? (
        <p role="status">Loading your selections…</p>
      ) : saved.length ? (
        <div className="stay-grid mt-8">
          {saved.map((s) => (
            <StayCard key={s.id} stay={s} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="Your next chapter is still out there"
          text="Save the stays you like, then compare up to three side by side."
        >
          <Button asChild>
            <Link to="/explore">
              Discover stays <ArrowRight />
            </Link>
          </Button>
        </EmptyState>
      )}
      {compared.length > 0 && (
        <section className="compare-section">
          <div className="section-heading">
            <h2>
              <ArrowLeftRight className="inline mr-2" />
              Compare your fit
            </h2>
            <p>{compared.length} of 3 options</p>
          </div>
          <div className="compare-scroll">
            <table>
              <thead>
                <tr>
                  <th>Public catalogue comparison</th>
                  {compared.map((s) => (
                    <th key={s.id}>
                      {s.name}
                      <Button variant="link" onClick={() => toggleCompare(s.id)}>
                        Remove
                      </Button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  "Locality",
                  "Room options",
                  "Monthly PG guidance",
                  "Exact xplore quote",
                  "Availability",
                  "Capacity & amenities",
                  "Source",
                ].map((field) => (
                  <tr key={field}>
                    <th>{field}</th>
                    {compared.map((s) => (
                      <td key={s.id}>
                        {field === "Locality" ? (
                          s.locality
                        ) : field === "Room options" ? (
                          s.roomOptions.join(" / ")
                        ) : field === "Monthly PG guidance" ? (
                          s.monthlyBand ? (
                            `${money(s.monthlyBand[0], 2)}–${money(s.monthlyBand[1], 2)} / month`
                          ) : (
                            "Ask Gharpayy"
                          )
                        ) : field === "Exact xplore quote" ? (
                          "On request"
                        ) : field === "Availability" ? (
                          "On request"
                        ) : field === "Source" ? (
                          <a
                            className="text-primary underline"
                            href={s.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Gharpayy · {s.retrievedAt}
                          </a>
                        ) : (
                          "To confirm"
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
