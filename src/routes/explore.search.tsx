import { validateSearch as staySearch } from "@/features/explore/domain/inventory";
import { SearchPage } from "@/features/explore/pages/search";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/search")({
  validateSearch: staySearch,
  head: () =>
    exploreHead(
      "Search Bengaluru stays",
      "Filter extended stays by dates, locality, guests and amenities, with monthly PG guidance and an exact quote on request.",
    ),
  component: Page,
});
function Page() {
  const search = Route.useSearch();
  return <SearchPage search={search} />;
}
