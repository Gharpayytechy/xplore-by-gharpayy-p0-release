import { inventory, validateSearch as staySearch } from "@/features/explore/domain/inventory";
import { StayPage } from "@/features/explore/pages/stay-detail";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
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
  return <StayPage key={id} id={id} search={search} />;
}
