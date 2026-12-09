import { LiveOperationsPage } from "@/features/admin/pages/live-operations";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/enquiries")({
  head: () => ({
    ...exploreHead(
      "Enquiry operations — local training",
      "Isolated xplore operations training workspace. No live operational data or staff authentication.",
    ),
    meta: [
      ...exploreHead(
        "Enquiry operations — local training",
        "Isolated xplore operations training workspace. No live operational data or staff authentication.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveOperationsPage kind="enquiries" />,
});
