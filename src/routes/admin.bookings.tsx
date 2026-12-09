import { LiveCommercialPage } from "@/features/admin/pages/live-commercial";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/bookings")({
  head: () => ({
    ...exploreHead(
      "Reservation operations — local training",
      "Isolated xplore operations training workspace. No live operational data or staff authentication.",
    ),
    meta: [
      ...exploreHead(
        "Reservation operations — local training",
        "Isolated xplore operations training workspace. No live operational data or staff authentication.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveCommercialPage kind="bookings" />,
});
