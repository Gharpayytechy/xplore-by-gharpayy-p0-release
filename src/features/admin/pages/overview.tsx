import { Button } from "@/components/ui/button";
import { Toolbar } from "@/features/admin/components/admin-layout";
import { Empty, PageHeading, Table } from "@/features/admin/components/admin-ui";
import { metrics } from "@/features/admin/domain/reporting";
import { useAdmin } from "@/features/admin/state/admin-state";
import { FinanceSummary } from "@/features/finance/components/finance-summary";
import { Link } from "@tanstack/react-router";
import { Activity, AlertTriangle, ArrowRight, CalendarDays } from "lucide-react";

export function OverviewPage() {
  const { w, filters, dispatch } = useAdmin();
  const m = metrics(w, filters);
  return (
    <>
      <PageHeading
        eyebrow="DAILY OPERATIONS"
        title="Your operating picture"
        description="Counts and denominators from this browser’s training records only."
        action={
          <Button asChild>
            <Link to="/admin/enquiries">
              Open inbox <ArrowRight />
            </Link>
          </Button>
        }
      />
      <Toolbar />
      {!w.properties.length && !w.enquiries.length && (
        <div className="ops-first-run">
          <div>
            <h2>Start with a clear workspace.</h2>
            <p>No actual metrics or operational data are connected.</p>
          </div>
          <Button variant="outline" onClick={() => dispatch({ type: "training" })}>
            Load synthetic training records
          </Button>
        </div>
      )}
      <div className="ops-metrics">
        {[
          ["Enquiries", m.total, "All matching records"],
          ["Locally confirmed", m.confirmed, `${m.confirmed} / ${m.total} enquiries`],
          [
            "Conversion",
            m.conversion === null ? "Unknown" : `${m.conversion}%`,
            "Local confirmations / enquiries",
          ],
          ["Inventory coverage", `${m.known} / ${m.units}`, "Known room-days today"],
        ].map(([label, value, note]) => (
          <div key={String(label)}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </div>
        ))}
      </div>
      <FinanceSummary />
      <div className="ops-overview-grid">
        <section>
          <div className="ops-section-head">
            <h2>Enquiry pipeline</h2>
            <Button variant="link" asChild>
              <Link to="/admin/enquiries">
                View <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="ops-pipeline">
            {m.stageCounts.map((s) => (
              <div key={s.stage}>
                <span>{s.stage}</span>
                <div>
                  <progress value={s.count} max={s.denominator || 1} />
                  <strong>{s.count}</strong>
                </div>
                <small>of {s.denominator} enquiries</small>
              </div>
            ))}
          </div>
        </section>
        <section>
          <div className="ops-section-head">
            <h2>Inventory & listing readiness</h2>
            <Button asChild variant="link">
              <Link to="/admin/properties">
                Review <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="ops-readiness">
            <BuildingMark />
            <strong>
              {m.complete} / {m.properties}
            </strong>
            <p>Properties with all tracked fields filled</p>
            <small>Published PG tiers never become exact stay quotes.</small>
          </div>
        </section>
      </div>
      <div className="ops-overview-grid">
        <section>
          <h2 className="ops-section-title">Today’s movement</h2>
          <Table headers={["Action", "Reservation", "Date"]}>
            {[
              ...m.arrivals.map((b) => ({ ...b, action: "Arrival" })),
              ...m.departures.map((b) => ({ ...b, action: "Departure" })),
            ].map((b) => (
              <tr key={b.id + b.action}>
                <td>{b.action}</td>
                <td>{w.enquiries.find((e) => e.id === b.enquiryId)?.alias}</td>
                <td>{b.action === "Arrival" ? b.from : b.to}</td>
              </tr>
            ))}
          </Table>
          {!m.arrivals.length && !m.departures.length && (
            <Empty title="No arrivals or departures today" />
          )}
        </section>
        <section>
          <h2 className="ops-section-title">Attention queue</h2>
          <div className="ops-attention">
            <Link to="/admin/tasks">
              <AlertTriangle />
              <span>
                <strong>{m.overdue.length} overdue actions</strong>
                <small>Open tasks past SLA date</small>
              </span>
              <ArrowRight />
            </Link>
            <Link to="/admin/enquiries">
              <Activity />
              <span>
                <strong>{m.exceptions.length} enquiry exceptions</strong>
                <small>Missing property, dates or consent</small>
              </span>
              <ArrowRight />
            </Link>
          </div>
        </section>
      </div>
      <h2 className="ops-section-title">Source conversion</h2>
      <Table headers={["Source", "Enquiries", "Confirmed stage", "Denominator"]}>
        {m.channels.map((c) => (
          <tr key={c.channel}>
            <td>{c.channel}</td>
            <td>{c.count}</td>
            <td>{c.confirmed}</td>
            <td>
              {c.confirmed} / {c.count}
            </td>
          </tr>
        ))}
      </Table>
      {!m.channels.length && <Empty title="No source records yet" />}
    </>
  );
}

function BuildingMark() {
  return <CalendarDays className="text-primary" />;
}
