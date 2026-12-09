import { LiveBusinessPage } from "@/features/admin/pages/live-business";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/relocation")({
  head: () => ({
    ...exploreHead(
      "Relocation cohorts — local training",
      "Isolated xplore operations training workspace. No live operational data or staff authentication.",
    ),
    meta: [
      ...exploreHead(
        "Relocation cohorts — local training",
        "Isolated xplore operations training workspace. No live operational data or staff authentication.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveBusinessPage kind="cohorts" />,
});
