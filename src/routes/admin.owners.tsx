import { LiveOperationsPage } from "@/features/admin/pages/live-operations";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/owners")({
  head: () => ({
    ...exploreHead(
      "Owner onboarding",
      "Authenticated Xplore operations console backed by live server records.",
    ),
    meta: [
      ...exploreHead(
        "Owner onboarding",
        "Authenticated Xplore operations console backed by live server records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveOperationsPage kind="ownerships" />,
});
