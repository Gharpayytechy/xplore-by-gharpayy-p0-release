import { StayHereHub } from "@/features/stay-request/pages/stay-here";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/stay-here/")({
  head: () => ({
    meta: [
      { title: "Stay Here landing versions | xplore by Gharpayy" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: StayHereHub,
});
