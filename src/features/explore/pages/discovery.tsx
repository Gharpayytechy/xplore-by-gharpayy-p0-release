import { Button } from "@/components/ui/button";
import { HeroBackgroundSlideshow } from "@/features/explore/components/hero-background-slideshow";
import { SearchBar } from "@/features/explore/components/search-controls";
import { heroSlides } from "@/features/explore/data/hero-slides";
import { personas, personaSearch } from "@/features/explore/data/personas";
import {
  localities,
  money,
  monthlyPgBands,
  searchDefaults,
} from "@/features/explore/domain/inventory";
import { PersonaStrip, WhyXplore } from "@/features/explore/pages/journeys";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowRight, Building2, Check, Home, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { catalogue, type PublicProperty } from "@/features/auth/api";

export function DiscoveryPage() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  useEffect(() => {
    void catalogue()
      .then((result) => setProperties(result.properties))
      .catch((error: unknown) =>
        setCatalogueError(error instanceof Error ? error.message : "Catalogue unavailable."),
      );
  }, []);
  const navigate = useNavigate();
  const relocationPersona = personas.find((persona) => persona.slug === "relocating-employee");
  const relocationSearch = relocationPersona ? personaSearch(relocationPersona) : searchDefaults;
  return (
    <>
      <section className="home-hero page-width">
        <HeroBackgroundSlideshow slides={heroSlides} />
        <span className="photo-label">FURNISHED STAYS · BENGALURU</span>
        <div className="home-hero-copy">
          <span className="hero-kicker">A HOME FOR EVERYTHING LIFE BRINGS NEXT.</span>
          <h1>
            New city. New chapter.
            <br />
            <em>Somewhere to call home.</em>
          </h1>
          <p>
            Furnished longer stays for the moves, beginnings and in-between moments that bring you
            to Bengaluru.
          </p>
        </div>
      </section>
      <div className="home-search page-width">
        <SearchBar />
      </div>
      <section className="persona-section page-width" aria-labelledby="persona-heading">
        <div className="section-heading">
          <div>
            <span className="eyebrow">START WITH YOUR SITUATION</span>
            <h2 id="persona-heading">What brings you here?</h2>
            <p>
              Choose a chapter. We’ll suggest a useful duration, locality and everyday essentials.
            </p>
          </div>
        </div>
        <PersonaStrip />
      </section>
      <section className="page-width inventory-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">A FEW GOOD PLACES TO START</span>
            <h2>Stay a while. Feel at home.</h2>
            <p>Gharpayy’s public catalogue · extended-stay availability on request.</p>
          </div>
          <Button variant="link" asChild>
            <Link to="/explore/search" search={searchDefaults}>
              Explore the catalogue <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="stay-grid">
          {properties.map((property) => (
            <article className="stay-card" key={property.publicId}>
              <h3>{property.name}</h3>
              <p>{property.locality}</p>
              <p>{property.publishedFacts.slice(0, 2).join(" · ")}</p>
            </article>
          ))}
        </div>
        {catalogueError && <p role="alert">{catalogueError}</p>}
        {!catalogueError && properties.length === 0 && <p>Published properties are loading.</p>}
        <p className="demo-inline">
          Rates and availability confirmed for your dates. Published monthly PG guidance is separate
          from your exact xplore quote.
        </p>
      </section>
      <section className="first-fourteen page-width">
        <div className="fourteen-number">
          14
          <span>
            nights to
            <br />
            find your feet
          </span>
        </div>
        <div>
          <span className="eyebrow">YOUR FIRST 14 DAYS</span>
          <h2>
            Start work with a home base.
            <br />
            Find your forever place later.
          </h2>
          <p>
            Propose a 14-night relocation stay near work. Ask for the exact stay quote and deposit,
            then choose how you would like the stay to be funded. Shorter stays require
            confirmation.
          </p>
          <ul className="check-list">
            <li>
              <Check />
              Explore the public Gharpayy catalogue
            </li>
            <li>
              <Check />
              Employee chooses location and dates
            </li>
            <li>
              <Check />
              Employer-sponsored, allowance or employee-pays requests
            </li>
          </ul>
          <div className="hero-actions">
            <Button size="lg" asChild>
              <Link to="/relocate">
                Plan your first 14 days <ArrowRight />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/companies">For HR & People Ops</Link>
            </Button>
          </div>
        </div>
        <aside>
          <span className="eyebrow">A GENTLER LANDING</span>
          <p>
            Arrival essentials. First-workday planning. A permanent-home checklist. Optional next
            steps, only if you ask.
          </p>
          <Link to="/relocate">
            See the relocation checklist <ArrowRight />
          </Link>
        </aside>
      </section>
      <section className="page-width locality-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">FIND YOUR NEIGHBOURHOOD</span>
            <h2>A little closer to everyday life.</h2>
          </div>
        </div>
        <div className="locality-grid">
          {localities.map((locality) => (
            <Link key={locality} to="/explore/search" search={{ ...searchDefaults, q: locality }}>
              {locality}
              <ArrowRight />
            </Link>
          ))}
        </div>
      </section>
      <section className="page-width inventory-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">PUBLISHED MONTHLY PG GUIDANCE</span>
            <h2>A starting point, not your stay quote.</h2>
            <p>
              Monthly PG categories published by Gharpayy. Your dates, room, deposit and inclusions
              need a separate quote.
            </p>
          </div>
        </div>
        <div className="stay-grid">
          {monthlyPgBands.map((band) => (
            <div key={band.name}>
              <h3>{band.name}</h3>
              <p>
                {money(band.min)}–{money(band.max)} / month
              </p>
            </div>
          ))}
        </div>
        <p className="fine-print mt-4">
          <a
            href="https://gharpayy.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            Gharpayy public pricing
          </a>{" "}
          · Retrieved 2026-12-04. Location pages advertise 1–12 month stays; 5–28-night requests are
          subject to confirmation.
        </p>
      </section>
      <WhyXplore />
      <section className="handoff-section page-width">
        <div>
          <Building2 />
          <span className="eyebrow">FOR HR & PEOPLE OPS</span>
          <h2>Give every new joiner a softer landing.</h2>
          <p>
            Plan an arrival window and proposed allowance. Sponsorship and room arrangements remain
            subject to employer and Gharpayy approval.
          </p>
          <Button variant="outline" asChild>
            <Link to="/companies">
              Plan company stays <ArrowRight />
            </Link>
          </Button>
        </div>
        <div>
          <Home />
          <span className="eyebrow">FOR OWNERS</span>
          <h2>Make room for someone’s next chapter.</h2>
          <p>
            Prepare a local property outline, then contact Gharpayy directly to discuss suitability
            and written terms.
          </p>
          <Button variant="outline" asChild>
            <Link to="/explore/for-owners">
              Prepare an owner enquiry <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
      <section className="page-width final-search">
        <ShieldCheck />
        <div>
          <h2>Clarity before commitment.</h2>
          <p>
            Explore by locality and trip purpose. Request the exact quote and written terms before
            committing.
          </p>
        </div>
        <Button asChild>
          <Link to="/explore/search" search={relocationSearch}>
            Start with 14 nights <ArrowRight />
          </Link>
        </Button>
      </section>
    </>
  );
}
