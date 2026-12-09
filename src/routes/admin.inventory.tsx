import { LiveOperationsPage } from "@/features/admin/pages/live-operations";
import { LiveAvailabilityPage } from "@/features/admin/pages/live-availability";
import { LivePricingPage } from "@/features/admin/pages/live-pricing";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/inventory")({
  head: () => ({
    ...exploreHead(
      "Room and bed inventory",
      "Authenticated Xplore operations console backed by live server records.",
    ),
    meta: [
      ...exploreHead(
        "Room and bed inventory",
        "Authenticated Xplore operations console backed by live server records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => (
    <>
      <LiveOperationsPage kind="units" />
      <LiveAvailabilityPage />
      <LivePricingPage />
    </>
  ),
});
