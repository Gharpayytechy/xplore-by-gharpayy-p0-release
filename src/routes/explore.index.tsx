import { DiscoveryPage } from "@/features/explore/pages/discovery";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/")({
  head: () =>
    exploreHead(
      "Explore Gharpayy stays",
      "New city. New chapter. Somewhere to call home. Discover furnished stays for life’s transitions in Bengaluru.",
    ),
  component: DiscoveryPage,
});
