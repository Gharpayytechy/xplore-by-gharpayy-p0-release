import { Button } from "@/components/ui/button";
import { Toolbar } from "@/features/admin/components/admin-layout";
import { Field, Money, PageHeading, Table } from "@/features/admin/components/admin-ui";
import { metrics, reportCsv } from "@/features/admin/domain/reporting";
import { useAdmin } from "@/features/admin/state/admin-state";
import { Download } from "lucide-react";
import { useState } from "react";

export function ReportsPage() {
  const { w, filters, setFilters } = useAdmin();
  const m = metrics(w, filters);
  const [exported, setExported] = useState("");
  const download = () => {
    const blob = new Blob([reportCsv(w, filters)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "xplore-training-enquiries.csv";
    a.click();
    URL.revokeObjectURL(url);
    setExported(`${m.total} local enquiry records exported.`);
  };
  return (
    <>
      <PageHeading
        eyebrow="LOCAL RECORDS, EXPLICIT DENOMINATORS"
        title="Reports"
        description="Date, zone, property, source and cohort analysis. No actual company performance is implied."
        action={
          <Button onClick={download}>
            <Download />
            Export local CSV
          </Button>
        }
      />
      <Toolbar />
      <div className="ops-subbar">
        <Field label="Channel">
          <select
            value={filters.channel}
            onChange={(e) => setFilters({ ...filters, channel: e.target.value })}
          >
            <option value="">All channels</option>
            {Array.from(new Set(w.enquiries.map((e) => e.channel))).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
        <span>{m.total} matching local enquiries</span>
      </div>
      {exported && (
        <p className="ops-feedback" role="status">
          {exported}
        </p>
      )}
      <h2 className="ops-section-title">Current-stage distribution</h2>
      <Table headers={["Pipeline stage", "Records at stage", "Denominator", "Share"]}>
        {m.stageCounts.map((s) => (
          <tr key={s.stage}>
            <td>{s.stage}</td>
            <td>{s.count}</td>
            <td>{s.denominator} enquiries</td>
            <td>{s.denominator ? `${Math.round((s.count / s.denominator) * 100)}%` : "Unknown"}</td>
          </tr>
        ))}
      </Table>
      <h2 className="ops-section-title">Source conversion</h2>
      <Table headers={["Channel", "Enquiries", "Confirmed / checked in / out", "Conversion"]}>
        {m.channels.map((c) => (
          <tr key={c.channel}>
            <td>{c.channel}</td>
            <td>{c.count}</td>
            <td>
              {c.confirmed} / {c.count}
            </td>
            <td>{c.count ? `${Math.round((c.confirmed / c.count) * 100)}%` : "Unknown"}</td>
          </tr>
        ))}
      </Table>
      <h2 className="ops-section-title">Employer cohorts</h2>
      <Table headers={["Cohort", "Members", "Allowance", "Funding", "Local approval"]}>
        {w.cohorts
          .filter(
            (c) =>
              !c.archived &&
              (!filters.property || c.propertyId === filters.property) &&
              (!filters.from || c.from >= filters.from) &&
              (!filters.to || c.from <= filters.to),
          )
          .map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{c.members}</td>
              <td>
                <Money value={c.allowance} />
              </td>
              <td>{c.funding}</td>
              <td>{c.approval}</td>
            </tr>
          ))}
      </Table>
      <p className="fine-print mt-4">
        Pipeline figures are current-stage counts, not historical conversion events. Export excludes
        contact information and protects CSV formula cells.
      </p>
    </>
  );
}
