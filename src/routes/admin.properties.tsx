import { LivePropertiesPage } from "@/features/admin/pages/live-properties";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/properties")({
  head: () => ({
    ...exploreHead("Property catalogue", "Database-backed property operations."),
    meta: [
      ...exploreHead("Property catalogue", "Database-backed property operations.").meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: LivePropertiesPage,
});
