import { SavedPage } from "@/features/explore/pages/saved";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/saved")({
  head: () =>
    exploreHead(
      "Saved stays & comparison",
      "Shortlist and compare xplore stays before requesting your stay.",
    ),
  component: SavedPage,
});
