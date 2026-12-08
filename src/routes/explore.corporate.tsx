import { CorporatePage } from "@/features/explore/pages/corporate";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/explore/corporate")({
  head: () =>
    exploreHead(
      "Extended stays for teams",
      "Find furnished team homes in Bengaluru and request an exact longer-stay quote.",
    ),
  component: CorporatePage,
});
