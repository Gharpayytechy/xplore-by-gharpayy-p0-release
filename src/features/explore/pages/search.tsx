import { usePublishedProperties } from "@/features/explore/data/live-catalogue";
import { Button } from "@/components/ui/button";
import { FilterDrawer, SearchBar } from "@/features/explore/components/search-controls";
import { EmptyState } from "@/features/explore/components/shared";
import { StayCard } from "@/features/explore/components/stay-card";
import { personas } from "@/features/explore/data/personas";
import {
  type SearchValues,
  filterStays,
  localities,
  minimumNightsFor,
  searchDefaults,
} from "@/features/explore/domain/inventory";
import { RequestWizardButton } from "@/features/stay-request/components/request-wizard";
import { dateError } from "@/lib/stay-dates";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

export function SearchPage({ search }: { search: SearchValues }) {
  const { properties, isPending, isError } = usePublishedProperties();
  const navigate = useNavigate();
  const stays = filterStays(search, properties);
  const error =
    search.from || search.to ? dateError(search.from, search.to, minimumNightsFor(search)) : "";
  const apply = (value: SearchValues) => void navigate({ to: "/explore/search", search: value });
  const activePurpose = personas.find((persona) => persona.slug === search.purpose)?.shortName;
  return (
    <>
      <div className="sticky-search search-page-bar">
        <div className="page-width">
          <SearchBar key={JSON.stringify(search)} initial={search} />
        </div>
      </div>
      <section className="page-width search-results">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span>
            <h1>{search.q || search.collection || activePurpose || "Stays in Bengaluru"}</h1>
            <p>
              {stays.length} catalogue options · availability on request
              {search.programme === "first-14-days" ? " · First 14 Days programme" : ""}
            </p>
          </div>
          <div className="flex gap-2 items-center">
            <label className="sr-only" htmlFor="sort">
              Sort stays
            </label>
            <select
              id="sort"
              value={search.sort}
              onChange={(event) => apply({ ...search, sort: event.target.value })}
            >
              <option value="match">Best match</option>
              <option value="name">Name: A–Z</option>
            </select>
            <FilterDrawer value={search} onApply={apply} />
          </div>
        </div>
        <div className="active-filters">
          {[
            search.type !== "All stays" ? search.type : "",
            search.amenities,
            search.gender !== "Any" ? search.gender : "",
            search.collection,
            activePurpose ?? "",
          ]
            .filter(Boolean)
            .map((filter) => (
              <span key={filter}>{filter}</span>
            ))}
          <Button
            variant="link"
            size="sm"
            onClick={() => apply({ ...searchDefaults, from: search.from, to: search.to })}
          >
            Clear filters
          </Button>
          <Button
            variant="link"
            size="sm"
            onClick={async (event) => {
              const button = event.currentTarget;
              try {
                await navigator.clipboard.writeText(window.location.href);
                button.textContent = "Link copied";
              } catch {
                button.textContent = "Use address bar";
              }
            }}
          >
            Share search
          </Button>
        </div>
        {error && (
          <p className="validation-error" role="alert">
            {error}
          </p>
        )}
        {isError ? (
          <p role="alert">The property catalogue is unavailable.</p>
        ) : isPending ? (
          <p role="status">Loading properties…</p>
        ) : stays.length ? (
          <div className="stay-grid">
            {stays.map((stay) => (
              <StayCard key={stay.id} stay={stay} search={search} />
            ))}
          </div>
        ) : (
          <EmptyState
            title={error ? "Let’s fix those dates" : "No stays fit just yet"}
            text={error || "Try another locality, or fewer room preferences."}
          >
            <div className="flex gap-2 flex-wrap justify-center">
              <Button onClick={() => apply(searchDefaults)}>Reset search</Button>
              <RequestWizardButton
                variant="explore-no-fit"
                buttonVariant="secondary"
                initial={{ ...(localities.includes(search.q) ? { area: search.q } : {}) }}
              >
                Guided request
              </RequestWizardButton>
              <Button variant="outline" asChild>
                <Link
                  to="/stay-request"
                  search={{
                    ...(localities.includes(search.q) ? { area: search.q } : {}),
                    ...(search.purpose ? { purpose: search.purpose } : {}),
                  }}
                >
                  Tell us your requirements <ArrowRight />
                </Link>
              </Button>
            </div>
          </EmptyState>
        )}
        <p className="demo-inline">
          Dates are proposed requests, not live availability. Guest count and amenities are
          requirements to confirm. Rates and availability confirmed for your dates.
        </p>
      </section>
    </>
  );
}
