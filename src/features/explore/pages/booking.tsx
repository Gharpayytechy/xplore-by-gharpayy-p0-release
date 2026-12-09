import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { RequestAction } from "@/features/explore/components/request-action";
import { EmptyState } from "@/features/explore/components/shared";
import { usePublishedProperties } from "@/features/explore/data/live-catalogue";
import { type SearchValues, searchDefaults } from "@/features/explore/domain/inventory";
import { PublishedStayPage } from "@/features/explore/pages/stay-detail";
import { Link, useNavigate } from "@tanstack/react-router";

export type BookingSearch = SearchValues & { id: string; mode: string };

export function BookingPage({ search }: { search: BookingSearch }) {
  const { properties, isPending } = usePublishedProperties();
  const navigate = useNavigate();
  if (search.id) return <PublishedStayPage key={search.id} id={search.id} search={search} />;
  return (
    <section className="page-width">
      <EmptyState
        title="Request a stay directly"
        text="Choose a property or discuss your requirements with Gharpayy."
      >
        {!!properties.length && (
          <Select
            onValueChange={(id) =>
              void navigate({ to: "/explore/booking", search: { ...search, id } })
            }
          >
            <SelectTrigger aria-label="Choose a property">
              <SelectValue placeholder="Choose a property" />
            </SelectTrigger>
            <SelectContent>
              {properties.map((property) => (
                <SelectItem key={property.id} value={property.id}>
                  {property.name} · {property.locality}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {isPending && <p role="status">Loading properties…</p>}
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
