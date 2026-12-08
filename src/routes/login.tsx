import { LocalProfilePage } from "@/features/explore/pages/local-profile";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/login")({
  head: () =>
    exploreHead(
      "Your local profile",
      "Save your name, phone, preferred area and monthly budget on this device only.",
    ),
  component: () => <LocalProfilePage mode="login" />,
});
