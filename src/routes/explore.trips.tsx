import { TripsPage } from "@/features/explore/pages/trips";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/trips")({
  head: () =>
    exploreHead(
      "My stay plans",
      "Review unsent stay and tour plans saved on this device and continue with official Gharpayy contact.",
    ),
  component: TripsPage,
});
