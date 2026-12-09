import { validateSearch } from "@/features/explore/domain/inventory";
import { PublishedStayPage } from "@/features/explore/pages/stay-detail";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/explore/stay/$id")({
  validateSearch,
  head: () =>
    exploreHead("Property details", "Explore verified property information and request a stay."),
  component: Page,
});

function Page() {
  const { id } = Route.useParams();
  return <PublishedStayPage key={id} id={id} search={Route.useSearch()} />;
}
