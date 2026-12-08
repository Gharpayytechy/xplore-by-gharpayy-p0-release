import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, Field, PageHeading, Table } from "@/features/admin/components/admin-ui";
import type { Settings } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { FinanceSettings } from "@/features/finance/components/finance-settings";
import { AlertTriangle } from "lucide-react";
import { useState } from "react";

export function SettingsPage() {
  const { w, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Settings>(structuredClone(w.settings));
  const [saved, setSaved] = useState(false);
  const capabilities = [
    "Read",
    "Capture enquiry",
    "Manage tasks",
    "Edit inventory",
    "Approve quote",
    "Confirm booking",
  ];
  return (
    <>
      <PageHeading
        eyebrow="CONFIGURATION PREVIEW"
        title="Settings & audit"
        description="Role configuration does not enforce permissions. This console has no staff authentication."
      />
      <div className="ops-security-warning">
        <AlertTriangle />
        <div>
          <strong>Publication blocked</strong>
          <p>
            Verified server-side staff authentication, RBAC, access controls, audit retention and a
            protected admin deployment are required before real operational use.
          </p>
        </div>
      </div>
      <div className="ops-form-grid ops-settings-form">
        <Field label="Zones (comma separated)">
          <Input
            value={draft.zones.join(", ")}
            onChange={(e) =>
              setDraft({
                ...draft,
                zones: e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field label="Synthetic team aliases (comma separated)">
          <Input
            value={draft.team.join(", ")}
            onChange={(e) =>
              setDraft({
                ...draft,
                team: e.target.value
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <Field label="Business hours open">
          <Input
            type="time"
            value={draft.open}
            onChange={(e) => setDraft({ ...draft, open: e.target.value })}
          />
        </Field>
        <Field label="Business hours close">
          <Input
            type="time"
            value={draft.close}
            onChange={(e) => setDraft({ ...draft, close: e.target.value })}
          />
        </Field>
        <Field label="WhatsApp routing number (configuration only)">
          <Input
            value={draft.routing}
            onChange={(e) => setDraft({ ...draft, routing: e.target.value })}
          />
        </Field>
      </div>
      <h2 className="ops-section-title">Roles matrix — not access enforcement</h2>
      <Table headers={["Capability", ...Object.keys(draft.roles)]}>
        {capabilities.map((cap) => (
          <tr key={cap}>
            <td>{cap}</td>
            {Object.entries(draft.roles).map(([role, values]) => (
              <td key={role}>
                <input
                  type="checkbox"
                  aria-label={`${role} ${cap}`}
                  checked={values.includes(cap)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      roles: {
                        ...draft.roles,
                        [role]: e.target.checked
                          ? [...values, cap]
                          : values.filter((x) => x !== cap),
                      },
                    })
                  }
                />
              </td>
            ))}
          </tr>
        ))}
      </Table>
      <Button
        className="mt-5"
        onClick={() => {
          if (dispatch({ type: "settings", value: draft })) setSaved(true);
        }}
      >
        Save local configuration
      </Button>
      {saved && (
        <p role="status" className="ops-feedback">
          Configuration saved locally; no permissions are enforced.
        </p>
      )}
      <FinanceSettings />
      <h2 className="ops-section-title">Local change timeline</h2>
      {w.audit.length ? (
        <Table headers={["Time", "Local actor", "Action", "Record"]}>
          {[...w.audit]
            .reverse()
            .slice(0, 100)
            .map((a) => (
              <tr key={a.id}>
                <td>{a.at.replace("T", " ").slice(0, 19)} UTC</td>
                <td>{a.actor}</td>
                <td>{a.action}</td>
                <td>{a.entity}</td>
              </tr>
            ))}
        </Table>
      ) : (
        <Empty title="No local changes yet" />
      )}
      <p className="fine-print mt-4">
        Browser audit history is editable and resettable, not tamper-proof or a production audit
        service.
      </p>
    </>
  );
}
