import { LocalProfilePage } from "@/features/explore/pages/local-profile";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/account")({
  head: () =>
    exploreHead(
      "Your account on this device",
      "Edit or clear the profile preferences saved only in this browser.",
    ),
  component: () => <LocalProfilePage mode="account" />,
});
