import { safeUtm } from "@/features/stay-request/domain/requirement";
import { stayHereVariants } from "@/features/stay-request/domain/variants";
import { ConciergePage } from "@/features/stay-request/pages/concierge";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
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
