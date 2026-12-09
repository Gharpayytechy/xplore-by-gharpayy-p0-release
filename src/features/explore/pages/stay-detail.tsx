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
import { canonicalListingUrl } from "@/config/public-handoffs";
import { RequestAction } from "@/features/explore/components/request-action";
import { EmptyState } from "@/features/explore/components/shared";
import { PropertyPhoto, StayCard } from "@/features/explore/components/stay-card";
import {
  GuestSelector,
  PriceBreakdown,
  Terms,
} from "@/features/explore/components/stay-detail-fields";
import { personas } from "@/features/explore/data/personas";
import {
  type SearchValues,
  type Stay,
  createDraft,
  localityRows,
  money,
  requestError,
} from "@/features/explore/domain/inventory";
import { useDemo } from "@/features/explore/state/demo-state";
import { addNights, iso, nights, stayConfig } from "@/lib/stay-dates";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  Building2,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Share2,
} from "lucide-react";
import { useState } from "react";

function GalleryImage({
  url,
  alt,
  className = "",
}: {
  url: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  return failed || !url ? (
    <span className="no-photo">
      <Building2 />
      Photo unavailable · Confirm with Gharpayy
    </span>
  ) : (
    <img className={className} src={url} alt={alt} onError={() => setFailed(true)} />
  );
}

export function PublishedStayPage({ id, search }: { id: string; search: SearchValues }) {
  const { properties, isPending, isError } = usePublishedProperties();
  const locality = localityRows.find((stay) => stay.id === id);
  if (!locality && isPending)
    return (
      <p className="page-width" role="status">
        Loading property…
      </p>
    );
  const stay = locality ?? properties.find((item) => item.id === id);
  if (!stay) {
    return (
      <p className="page-width" role="alert">
        {isError
          ? "The property catalogue is unavailable."
          : "This property is currently unavailable."}
      </p>
    );
  }
  return <StayPage key={id} stay={stay} search={search} properties={properties} />;
}

function StayPage({
  stay,
  search,
  properties,
}: {
  stay: Stay;
  search: SearchValues;
  properties: Stay[];
}) {
  const { id } = stay;
  const { state, toggleSaved, addTrip } = useDemo();
  const [gallery, setGallery] = useState(false);
  const [selectedImage, setImage] = useState(0);
  const image = Math.min(selectedImage, Math.max(0, stay.images.length - 1));
  const [duration, setDuration] = useState(
    () => nights(search.from, search.to) || (search.programme === "first-14-days" ? 14 : 5),
  );
  const [selection, setSelection] = useState<SearchValues>(() => ({
    ...search,
    room: stay?.roomOptions.includes(search.room) ? search.room : (stay?.roomOptions[0] ?? ""),
  }));
  const [attempt, setAttempt] = useState(false);
  const [share, setShare] = useState("Share");
  const [savedPlan, setSavedPlan] = useState(false);
  if (!stay)
    return (
      <div className="page-width">
        <EmptyState
          title="This stay is not in the current catalogue"
          text="Choose a Gharpayy property or ask for availability in your preferred area."
        >
          <Button asChild>
            <Link to="/explore">Discover stays</Link>
          </Button>
          <RequestAction search={search} />
        </EmptyState>
      </div>
    );
  const selected = { ...selection, to: selection.from ? addNights(selection.from, duration) : "" };
  const error = requestError(stay, selected);
  const count = nights(selected.from, selected.to);
  const change = (next: SearchValues) => {
    setSelection(next);
    setSavedPlan(false);
  };
  const invalid = () => {
    setAttempt(true);
    document
      .getElementById("stay-request-fields")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  };
  const unknown = "Confirm with Gharpayy";
  const facts = [
    ["Room types", stay.roomOptions.join(" / ") || unknown],
    ["Amenity notes", stay.amenityNotes || unknown],
    ["House rules", stay.houseRules || unknown],
    ["Property policy", stay.policy || unknown],
    ["Deposit & refund terms", stay.depositTerms || unknown],
    ["Cancellation & notice", stay.cancellationTerms || unknown],
    ["Landmark", stay.landmark || unknown],
  ];
  return (
    <section className="page-width detail-page">
      <Button variant="link" asChild className="px-0">
        <Link to="/explore/search" search={search}>
          <ArrowLeft />
          Back to stays
        </Link>
      </Button>
      <div className="detail-title">
        <div>
          <span className="eyebrow">
            GHARPAYY · {stay.kind === "property" ? "PUBLIC CATALOGUE" : "LOCALITY DISCOVERY"}
          </span>
          <h1>{stay.name}</h1>
          <p>
            <MapPin size={15} />
            {stay.locality}, Bengaluru
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(canonicalListingUrl(stay.id));
                setShare("Copied");
              } catch {
                setShare("Use address bar");
              }
            }}
          >
            <Share2 />
            {share}
          </Button>
          <Button variant="outline" onClick={() => toggleSaved(stay.id)}>
            <Heart fill={state.saved.includes(stay.id) ? "currentColor" : "none"} />
            {state.saved.includes(stay.id) ? "Saved" : "Save"}
          </Button>
        </div>
      </div>
      {stay.images.length ? (
        <>
          <div className={`gallery-grid ${stay.images.length === 1 ? "gallery-single" : ""}`}>
            {stay.images.slice(0, 3).map((photo, i) => (
              <Button
                key={`${photo.url}-${i}`}
                variant="ghost"
                className={`gallery-photo gallery-photo-${i}`}
                aria-label={`Open ${stay.name} photo ${i + 1}`}
                onClick={() => {
                  setImage(i);
                  setGallery(true);
                }}
              >
                <GalleryImage
                  url={photo.url}
                  alt={photo.alt || `${stay.name}, ${stay.locality} — photo ${i + 1}`}
                />
              </Button>
            ))}
            <Button
              className="gallery-open"
              variant="secondary"
              onClick={() => {
                setImage(0);
                setGallery(true);
              }}
            >
              View property photos
            </Button>
          </div>
          {stay.images.some((photo) => photo.origin === "sourced") &&
            stay.sourceUrl &&
            stay.retrievedAt && (
              <p className="fine-print mt-3">
                Sourced photo evidence was checked on {stay.retrievedAt}.{" "}
                <a
                  className="text-primary underline"
                  href={stay.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Property source
                </a>
              </p>
            )}
        </>
      ) : (
        <div className="stay-photo">
          <PropertyPhoto stay={stay} />
        </div>
      )}
      <div className="detail-columns">
        <div className="detail-content">
          <div className="detail-summary">
            <h2>
              {stay.kind === "property"
                ? "Your stay, before you decide."
                : "Find a property in this area."}
            </h2>
            <p>
              {stay.roomOptions.length
                ? `${stay.roomOptions.join(" / ")} room options published by Gharpayy`
                : "Property and room type: Confirm with Gharpayy"}
            </p>
          </div>
          <p className="description">
            {stay.kind === "property"
              ? `${stay.name} in ${stay.locality}. Confirm room facilities and terms for your dates.`
              : `Gharpayy lists ${stay.locality} as an area to explore. A property name, matching photographs and room details are not published in this catalogue. Confirm with Gharpayy.`}
          </p>
          <div className="detail-section">
            <h2>Rooms, everyday essentials & terms</h2>
            {Boolean(stay.publishedFacts?.length) && (
              <ul className="mb-3 list-disc pl-5">
                {stay.publishedFacts?.map((fact) => (
                  <li key={fact}>{fact}</li>
                ))}
              </ul>
            )}
            <dl className="property-facts">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd className="whitespace-pre-line">
                    {stay.kind === "property" ? value : "Confirm with Gharpayy"}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="detail-section">
            <h2>Price & availability</h2>
            <p>
              Exact xplore quote and date availability: <strong>Confirm with Gharpayy</strong>.
            </p>
            {stay.monthlyBand && (
              <p>
                {stay.monthlyTier} {money(stay.monthlyBand[0], 2)}–{money(stay.monthlyBand[1], 2)}{" "}
                per month · published guidance.
              </p>
            )}
            {stay.monthlyTier && !stay.monthlyBand && (
              <p>Monthly accommodation tier · {stay.monthlyTier}</p>
            )}
            {stay.publishedStayMonths && (
              <p>Published stay duration guidance · {stay.publishedStayMonths.join("–")} months.</p>
            )}
          </div>
          <div className="detail-section">
            <h2>Good to know before you stay</h2>
            <Terms minimum={5} />
          </div>
        </div>
        <aside className="booking-panel" id="stay-request-fields">
          <span className="eyebrow">REQUEST YOUR STAY</span>
          <h2>Request this stay</h2>
          <p className="fine-print">
            Availability and the complete stay price: Confirm with Gharpayy
          </p>
          <div className="date-inputs">
            <label>
              Check-in
              <Input
                type="date"
                aria-label="Check-in"
                value={selected.from}
                min={iso(new Date())}
                onChange={(e) => change({ ...selection, from: e.target.value })}
              />
            </label>
            <label>
              Check-out
              <Input type="date" aria-label="Check-out" value={selected.to} readOnly />
            </label>
          </div>
          <label className="field-label mt-4">
            Duration (nights)
            <Input
              type="number"
              inputMode="numeric"
              aria-label="Duration (nights)"
              min={5}
              max={28}
              step={1}
              value={Number.isFinite(duration) ? duration : ""}
              onChange={(e) => {
                setDuration(e.target.value === "" ? NaN : Number(e.target.value));
                setSavedPlan(false);
              }}
            />
          </label>
          <div className="duration-presets" aria-label="Duration presets">
            {stayConfig.presets.map((n) => (
              <Button
                key={n}
                variant={duration === n ? "default" : "outline"}
                size="sm"
                onClick={() => {
                  setDuration(n);
                  setSavedPlan(false);
                }}
              >
                {n === 28 ? "1 month" : `${n} nights`}
              </Button>
            ))}
          </div>
          <p className="fine-print mt-2">1 month = 28 nights</p>
          <GuestSelector
            value={selected.guests}
            onChange={(guests) => change({ ...selection, guests })}
          />
          <label className="field-label">
            Room type
            <select
              aria-label="Room type"
              value={selected.room}
              onChange={(e) => change({ ...selection, room: e.target.value })}
            >
              <option value="">Confirm with Gharpayy</option>
              {stay.roomOptions.map((room) => (
                <option key={room}>{room}</option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Total budget (INR, optional)
            <Input
              aria-label="Total budget (INR, optional)"
              type="number"
              min="0"
              inputMode="numeric"
              value={selected.budget}
              onChange={(e) => change({ ...selection, budget: e.target.value })}
            />
          </label>
          <label className="field-label">
            Purpose (optional)
            <select
              aria-label="Purpose (optional)"
              value={selected.purpose}
              onChange={(e) => change({ ...selection, purpose: e.target.value })}
            >
              <option value="">No preference</option>
              {personas.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <PriceBreakdown stay={stay} count={count} />
          {(attempt || selected.from) && error && (
            <p className="validation-error" role="alert">
              {Number.isInteger(duration)
                ? error
                : "Choose a whole-number duration between 5 and 28 nights."}
            </p>
          )}
          <RequestAction
            stay={stay}
            search={selected}
            error={Number.isInteger(duration) ? error : "Invalid duration"}
            onInvalid={invalid}
            className="w-full mt-4"
          />
          <Button
            variant="link"
            className="w-full"
            onClick={() => {
              setAttempt(true);
              if (error || !Number.isInteger(duration)) {
                invalid();
                return;
              }
              addTrip(createDraft(stay.id, selected));
              setSavedPlan(true);
            }}
            disabled={savedPlan}
          >
            {savedPlan ? "Plan saved · request not sent" : "Save local plan"}
          </Button>
          <p className="fine-print text-center">
            No reservation or payment. You choose whether to send in WhatsApp.
          </p>
        </aside>
      </div>
      <div className="mobile-stay-action">
        <span>
          <strong>Request this stay</strong>
          <small>Price & availability to confirm</small>
        </span>
        <RequestAction
          stay={stay}
          search={selected}
          error={Number.isInteger(duration) ? error : "Invalid duration"}
          onInvalid={invalid}
        />
      </div>
      <section className="related-section">
        <div className="section-heading">
          <h2>Other places to settle in</h2>
        </div>
        <div className="stay-grid">
          {properties
            .filter((s) => s.id !== id && s.kind === "property")
            .slice(0, 4)
            .map((s) => (
              <StayCard key={s.id} stay={s} search={selected} />
            ))}
        </div>
      </section>
      <Dialog open={gallery} onOpenChange={setGallery}>
        <DialogContent className="gallery-dialog">
          <DialogHeader>
            <DialogTitle>{stay.name} photos</DialogTitle>
            <DialogDescription>
              Property gallery · {image + 1} of {stay.images.length}. Confirm the offered room
              directly.
            </DialogDescription>
          </DialogHeader>
          {stay.images[image] && (
            <GalleryImage
              key={stay.images[image]?.url}
              className="lightbox-image"
              url={stay.images[image]?.url ?? ""}
              alt={stay.images[image]?.alt || `${stay.name} — photo ${image + 1}`}
            />
          )}
          <div className="flex justify-between">
            <Button
              variant="outline"
              onClick={() => setImage((image + stay.images.length - 1) % stay.images.length)}
            >
              <ChevronLeft />
              Previous
            </Button>
            <Button variant="outline" onClick={() => setImage((image + 1) % stay.images.length)}>
              Next
              <ChevronRight />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
