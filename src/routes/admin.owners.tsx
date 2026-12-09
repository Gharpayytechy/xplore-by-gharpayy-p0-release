import { LiveOperationsPage } from "@/features/admin/pages/live-operations";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/owners")({
  head: () => ({
    ...exploreHead(
      "Owner onboarding — local training",
      "Isolated Xplore operations training workspace with browser-local records.",
    ),
    meta: [
      ...exploreHead(
        "Owner onboarding — local training",
        "Isolated Xplore operations training workspace with browser-local records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveOperationsPage kind="ownerships" />,
});
