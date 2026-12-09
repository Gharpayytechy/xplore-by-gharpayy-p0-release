import { LiveOperationsPage } from "@/features/admin/pages/live-operations";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/enquiries")({
  head: () => ({
    ...exploreHead(
      "Enquiry operations",
      "Authenticated Xplore operations console backed by live server records.",
    ),
    meta: [
      ...exploreHead(
        "Enquiry operations",
        "Authenticated Xplore operations console backed by live server records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveOperationsPage kind="enquiries" />,
});
