import { LiveCommercialPage } from "@/features/admin/pages/live-commercial";
import { exploreHead } from "@/lib/page-meta";
import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/admin/invoices")({
  head: () => ({
    meta: [
      ...exploreHead(
        "Invoices & collections",
        "Invoice documents, collections, credits and refundable deposit ledger. Operational payment records only; no payment gateway.",
      ).meta,
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <LiveCommercialPage kind="invoices" />,
});
