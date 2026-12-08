import { RelocatePage } from "@/features/explore/pages/relocation";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/relocate")({
  head: () =>
    exploreHead(
      "Your first 14 days",
      "Plan a 14-night relocation stay near work, compare funding pathways and review monthly PG guidance without payment.",
    ),
  component: RelocatePage,
});
