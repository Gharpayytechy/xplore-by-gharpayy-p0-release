import { InvoicesPage } from "@/features/finance/pages/invoices";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/invoices")({
  head: () => ({
    meta: [
      ...exploreHead(
        "Training invoices & collections",
        "Gharpayy local training documents, receivables and refundable deposit ledger. No real payment or tax-compliance claim.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: InvoicesPage,
});
