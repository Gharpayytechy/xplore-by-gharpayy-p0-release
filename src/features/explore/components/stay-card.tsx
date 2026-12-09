import { Button } from "@/components/ui/button";
import {
  type SearchValues,
  type Stay,
  contactLink,
  money,
  searchDefaults,
} from "@/features/explore/domain/inventory";
import { useDemo } from "@/features/explore/state/demo-state";
import { Link } from "@tanstack/react-router";
import { ArrowLeftRight, ArrowRight, Building2, Heart, MapPin } from "lucide-react";
import { useState } from "react";

export function PropertyPhoto({
  stay,
  className = "",
  loading = "lazy",
}: {
  stay: Stay;
  className?: string;
  loading?: "lazy" | "eager";
}) {
  const [failedUrl, setFailedUrl] = useState("");
  const photo = stay.images[0];
  return photo?.url && failedUrl !== photo.url ? (
    <img
      className={className}
      src={photo.url}
      alt={photo.alt || `${stay.name} — property photo`}
      loading={loading}
      decoding="async"
      onError={() => setFailedUrl(photo.url)}
    />
  ) : (
    <div className={`no-photo ${className}`}>
      <Building2 />
      <span>Photo unavailable</span>
    </div>
  );
}

export function StayCard({ stay, search = searchDefaults }: { stay: Stay; search?: SearchValues }) {
  const { state, toggleSaved, toggleCompare } = useDemo();
  const saved = state.saved.includes(stay.id),
    compared = state.compare.includes(stay.id);
  return (
    <article className="stay-card">
      <div className="stay-photo">
        <Link
          to="/explore/stay/$id"
          params={{ id: stay.id }}
          search={search}
          aria-label={`View ${stay.name}`}
        >
          <PropertyPhoto stay={stay} />
        </Link>
        <Button
          variant="secondary"
          size="icon"
          className={`save-button ${saved ? "is-saved" : ""}`}
          aria-label={`${saved ? "Unsave" : "Save"} ${stay.name}`}
          onClick={() => toggleSaved(stay.id)}
        >
          <Heart fill={saved ? "currentColor" : "none"} />
        </Button>
        <span className="stay-type">
          {stay.roomOptions.length ? stay.roomOptions.join(" / ") : "Confirm with Gharpayy"}
        </span>
      </div>
      <div className="stay-card-body">
        <div className="stay-location">
          <MapPin size={12} />
          {stay.locality}
        </div>
        <Link
          className="stay-title"
          to="/explore/stay/$id"
          params={{ id: stay.id }}
          search={search}
        >
          {stay.name}
        </Link>
        <p className="fine-print">Extended-stay availability on request</p>
        <div className="card-price">
          <div>
            {stay.monthlyBand ? (
              <>
                <strong>
                  {money(stay.monthlyBand[0], 2)}–{money(stay.monthlyBand[1], 2)}
                </strong>
                <span> / month · PG guidance</span>
                <small>Not an exact xplore quote</small>
              </>
            ) : (
              <strong>Quote on request</strong>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${compared ? "Remove from" : "Add to"} compare ${stay.name}`}
            title="Compare stay"
            disabled={state.compare.length >= 3 && !compared}
            onClick={() => toggleCompare(stay.id)}
            className={compared ? "text-primary" : ""}
          >
            <ArrowLeftRight />
          </Button>
        </div>
        <Button variant="link" asChild className="px-0">
          <a href={contactLink(stay, search)} target="_blank" rel="noopener noreferrer">
            Request this stay <ArrowRight />
          </a>
        </Button>
      </div>
    </article>
  );
}
