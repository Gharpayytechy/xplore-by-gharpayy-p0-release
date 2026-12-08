import { OwnersPage } from "@/features/explore/pages/for-owners";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/for-owners")({
  head: () =>
    exploreHead(
      "Host a longer stay",
      "Share locality, room type and capacity, then send an owner enquiry through official Gharpayy contact.",
    ),
  component: OwnersPage,
});
