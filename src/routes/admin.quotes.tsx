import { LiveCommercialPage } from "@/features/admin/pages/live-commercial";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/quotes")({
  head: () => ({
    ...exploreHead(
      "Quote operations",
      "Authenticated Xplore operations console backed by live server records.",
    ),
    meta: [
      ...exploreHead(
        "Quote operations",
        "Authenticated Xplore operations console backed by live server records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveCommercialPage kind="quotes" />,
});
