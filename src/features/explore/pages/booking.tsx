import { Button } from "@/components/ui/button";
import { RequestAction } from "@/features/explore/components/request-action";
import { EmptyState } from "@/features/explore/components/shared";
import { type SearchValues, searchDefaults } from "@/features/explore/domain/inventory";
import { StayPage } from "@/features/explore/pages/stay-detail";
import { Link } from "@tanstack/react-router";

export type BookingSearch = SearchValues & { id: string; mode: string };

export function BookingPage({ search }: { search: BookingSearch }) {
  if (search.id) return <StayPage key={search.id} id={search.id} search={search} />;
  return (
    <section className="page-width">
      <EmptyState
        title="Request a stay directly"
        text="Choose a property or discuss your requirements with Gharpayy."
      >
        <Button asChild>
          <Link to="/explore/search" search={searchDefaults}>
            Find a stay
          </Link>
        </Button>
        <RequestAction search={search} />
      </EmptyState>
    </section>
  );
}
