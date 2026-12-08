import { PropertiesPage } from "@/features/admin/pages/properties";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/properties")({
  head: () => ({
    ...exploreHead(
      "Property catalogue — local training",
      "Isolated Xplore operations training workspace with browser-local records.",
    ),
    meta: [
      ...exploreHead(
        "Property catalogue — local training",
        "Isolated Xplore operations training workspace with browser-local records.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: PropertiesPage,
});
