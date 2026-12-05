import { createFileRoute } from "@tanstack/react-router";
import { ConciergePage } from "@/features/stay-request/variant-pages";
import { safeUtm } from "@/features/stay-request/requirement";
import { stayHereVariants } from "@/features/stay-request/variants";
import { exploreHead } from "@/lib/explore-meta";
const meta = stayHereVariants.find((v) => v.id === "concierge")!;
export const Route = createFileRoute("/stay-here/concierge")({
  validateSearch: (raw: Record<string, unknown>) => safeUtm(raw),
  head: () =>
    exploreHead(meta.title, `Furnished stays in Bengaluru for 5–28 nights. ${meta.summary}`),
  component: Page,
});
function Page() {
  const utm = Route.useSearch();
  return <ConciergePage utm={utm as Record<string, string>} />;
}
