import { CompaniesPage } from "@/features/explore/pages/companies";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/companies")({
  head: () =>
    exploreHead(
      "Relocation stays for HR & People Ops",
      "Propose a 14-night arrival window, funding pathway and allowance, then send a company enquiry through official Gharpayy contact.",
    ),
  component: CompaniesPage,
});
