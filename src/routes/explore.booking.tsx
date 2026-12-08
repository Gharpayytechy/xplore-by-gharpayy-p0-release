import { validateSearch as staySearch } from "@/features/explore/domain/inventory";
import { BookingPage } from "@/features/explore/pages/booking";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/booking")({
  validateSearch: (raw: Record<string, unknown>) => ({
    ...staySearch(raw),
    id: typeof raw["id"] === "string" ? raw["id"] : "",
    mode: typeof raw["mode"] === "string" ? raw["mode"] : "Stay request",
  }),
  head: () =>
    exploreHead(
      "Request a stay directly",
      "Choose your dates and request a stay directly from Gharpayy without a booking or payment step.",
    ),
  component: Page,
});
function Page() {
  const search = Route.useSearch();
  return <BookingPage search={search} />;
}
