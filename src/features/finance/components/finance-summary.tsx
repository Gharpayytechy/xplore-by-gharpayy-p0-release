import { Button } from "@/components/ui/button";
import { useAdmin } from "@/features/admin/state/admin-state";
import { financeMetrics } from "@/features/finance/domain/ledger";
import { inr } from "@/features/finance/domain/money";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";

export function FinanceSummary() {
  const { w, filters } = useAdmin();
  const m = financeMetrics(w, filters);
  return (
    <section className="finance-summary">
      <div className="ops-section-head">
        <h2>Collections & receivables</h2>
        <Button asChild variant="link">
          <Link to="/admin/invoices">
            Invoices <ArrowRight />
          </Link>
        </Button>
      </div>
      <div className="ops-metrics">
        {[
          ["Charge receivables", inr(m.receivables)],
          ["Net collected charges", inr(m.collection)],
          ["Refundable deposit liability", inr(m.deposit)],
          ["Expected invoiced charges", inr(m.expected)],
          ["Due invoices", m.due],
          ["Quote expiry within 24h", m.expiring],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong className="finance-metric-value">{value}</strong>
            <small>
              {m.count} issued non-void invoices · {m.collections} collection/refund records
            </small>
          </div>
        ))}
      </div>
      <p className="fine-print mt-3">
        Collection is recorded cash flow, not recognized revenue. Expected charges exclude
        refundable deposits, pro formas, drafts and voids; credits reduce expected charges.
      </p>
    </section>
  );
}
