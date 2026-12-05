import { createFileRoute } from "@tanstack/react-router";
import { StayHereHub } from "@/features/stay-request/variant-pages";
export const Route = createFileRoute("/stay-here/")({
  head: () => ({
    meta: [
      { title: "Stay Here landing versions | xplore by Gharpayy" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: StayHereHub,
});
