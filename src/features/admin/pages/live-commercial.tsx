import { LiveBookingsPage } from "./live-bookings";
import { LiveInvoicesPage } from "./live-invoices";
import { LiveQuotesPage } from "./live-quotes";

/** Route entry for the live commercial workflows; each kind has a dedicated page. */
export function LiveCommercialPage({ kind }: { kind: "quotes" | "bookings" | "invoices" }) {
  if (kind === "quotes") return <LiveQuotesPage />;
  if (kind === "bookings") return <LiveBookingsPage />;
  return <LiveInvoicesPage />;
}
