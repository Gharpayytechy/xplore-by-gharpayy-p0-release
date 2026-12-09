import { inventory, validateSearch as staySearch } from "@/features/explore/domain/inventory";
import { StayPage } from "@/features/explore/pages/stay-detail";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { catalogueProperty, type PublicProperty } from "@/features/auth/api";
import type { Stay } from "@/features/explore/domain/inventory";
export const Route = createFileRoute("/explore/stay/$id")({
  validateSearch: staySearch,
  head: ({ params }) => {
    const stay = inventory.find((s) => s.id === params.id);
    return exploreHead(
      stay?.name ?? "Stay not in catalogue",
      stay
        ? `${stay.name} in ${stay.locality}: official photographs, published room options and a direct xplore stay request.`
        : "Choose a current Gharpayy property or ask for availability in your preferred area.",
    );
  },
  component: Page,
});
function Page() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const [property, setProperty] = useState<Stay>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    void catalogueProperty(id)
      .then((p: PublicProperty) =>
        setProperty({
          id: p.publicId,
          name: p.name,
          locality: p.locality,
          kind: "property",
          sourceUrl: p.sourceUrl ?? "",
          retrievedAt: p.retrievedOn ?? "",
          publishedStayMonths: null,
          monthlyBand: null,
          roomOptions: p.roomOptions,
          publishedFacts: p.publishedFacts,
          images: p.photos.map((photo) => ({
            url: photo.sourceUrl,
            sourceUrl: photo.sourceUrl,
            matchedHeading: photo.matchedHeading,
            verifiedAt: photo.verifiedOn,
          })),
        }),
      )
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Property unavailable."));
  }, [id]);
  if (error)
    return (
      <main className="page-width">
        <p role="alert">{error}</p>
      </main>
    );
  if (!property) return <p role="status">Loading property…</p>;
  return <StayPage key={id} id={id} search={search} remoteStay={property} />;
}
