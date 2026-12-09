import { OwnerWorkspace } from "@/features/auth/owner-workspace";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/owner")({
  head: () => ({
    meta: [{ title: "Owner workspace · Xplore" }, { name: "robots", content: "noindex, nofollow" }],
  }),
  component: OwnerWorkspace,
});
