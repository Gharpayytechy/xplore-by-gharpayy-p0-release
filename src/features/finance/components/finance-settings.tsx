import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/features/admin/components/admin-ui";
import { useAdmin } from "@/features/admin/state/admin-state";
import type { Finance } from "@/features/finance/domain/finance-schema";
import { useState } from "react";

export function FinanceSettings() {
  const { w, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Finance["config"]>(w.finance.config);
  return (
    <section className="finance-settings">
      <h2 className="ops-section-title">Training document identity & instructions</h2>
      <div className="ops-form-grid">
        <Field label="Synthetic legal entity">
          <Input
            value={draft.entity}
            onChange={(e) => setDraft({ ...draft, entity: e.target.value })}
          />
        </Field>
        <Field label="Synthetic GSTIN field (optional)">
          <Input
            value={draft.gstin}
            onChange={(e) => setDraft({ ...draft, gstin: e.target.value })}
          />
        </Field>
        <Field label="Synthetic invoice address">
          <Input
            value={draft.address}
            onChange={(e) => setDraft({ ...draft, address: e.target.value })}
          />
        </Field>
        <label className="ops-check">
          <input
            type="checkbox"
            checked={draft.verified}
            onChange={(e) => setDraft({ ...draft, verified: e.target.checked })}
          />
          Staff-supplied identity verified — training assertion only
        </label>
        <Field label="Training payment instructions (no phone / live link)">
          <Textarea
            value={draft.paymentInstruction}
            onChange={(e) => setDraft({ ...draft, paymentInstruction: e.target.value })}
          />
        </Field>
        <label className="ops-check">
          <input
            type="checkbox"
            checked={draft.paymentVerified}
            onChange={(e) => setDraft({ ...draft, paymentVerified: e.target.checked })}
          />
          Explicitly verified training instructions
        </label>
      </div>
      <Button variant="outline" onClick={() => dispatch({ type: "financeConfig", value: draft })}>
        Save training document settings
      </Button>
      <p className="fine-print mt-3">
        All documents remain labelled training; no compliance claim. Tax is optional per charge line
        and never applied to refundable deposits by default. No live payment is configured.
      </p>
    </section>
  );
}
