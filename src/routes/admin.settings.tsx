import { LiveBusinessPage } from "@/features/admin/pages/live-business";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/settings")({
  head: () => ({
    ...exploreHead(
      "Operations configuration",
      "Authenticated Xplore operations console backed by live server records.",
    ),
    meta: [
      ...exploreHead(
        "Operations configuration",
        "Authenticated Xplore operations console backed by live server records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveBusinessPage kind="settings" />,
});
