import { Input } from "@/components/ui/input";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  ActionIcon,
  Confirm,
  CreateButton,
  Editor,
  Empty,
  Field,
  PageHeading,
  PropertySelect,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import type { Owner } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { id } from "@/lib/record-id";
import { Archive, Pencil } from "lucide-react";
import { useState } from "react";

export function OwnersPage() {
  const { w, filters, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Owner | null>(null);
  const [archive, setArchive] = useState<Owner | null>(null);
  const rows = w.owners.filter(
    (o) =>
      !o.archived &&
      (!filters.property || o.propertyId === filters.property) &&
      o.alias.toLowerCase().includes(filters.query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        eyebrow="LOCAL TRAINING"
        title="Owners"
        description="Browser-local training for synthetic owner contacts and onboarding checks. Readiness never grants access to a property."
        action={
          <CreateButton
            label="Add training owner"
            onClick={() =>
              setDraft({
                id: id("owner"),
                archived: false,
                alias: "",
                propertyId: "",
                contact: "Training contact alias only",
                agreement: false,
                identity: false,
                photos: false,
                terms: false,
                status: "New",
              })
            }
          />
        }
      />
      <Toolbar />
      {rows.length ? (
        <Table headers={["Owner alias", "Property", "Agreement readiness", "State", "Actions"]}>
          {rows.map((o) => (
            <tr key={o.id}>
              <td>
                <strong>{o.alias}</strong>
                <small>{o.contact}</small>
              </td>
              <td>{w.properties.find((p) => p.id === o.propertyId)?.name}</td>
              <td>
                {[o.agreement, o.identity, o.photos, o.terms].filter(Boolean).length} / 4 checks
              </td>
              <td>
                <Status>{o.status}</Status>
              </td>
              <td>
                <ActionIcon
                  title={`Edit owner ${o.alias}`}
                  onClick={() => setDraft(structuredClone(o))}
                >
                  <Pencil />
                </ActionIcon>
                <ActionIcon title={`Archive owner ${o.alias}`} onClick={() => setArchive(o)}>
                  <Archive />
                </ActionIcon>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No training owner records" />
      )}
      <Editor
        open={Boolean(draft)}
        title="Training owner onboarding"
        onClose={() => setDraft(null)}
        onSave={() => {
          if (draft && dispatch({ type: "owner", value: draft })) setDraft(null);
        }}
      >
        {draft && (
          <div className="ops-form-grid">
            <Field label="Synthetic owner alias">
              <Input
                value={draft.alias}
                onChange={(e) => setDraft({ ...draft, alias: e.target.value })}
              />
            </Field>
            <Field label="Synthetic contact alias (no phone/email)">
              <Input
                value={draft.contact}
                onChange={(e) => setDraft({ ...draft, contact: e.target.value })}
              />
            </Field>
            <Field label="Property">
              <PropertySelect
                value={draft.propertyId}
                onChange={(propertyId) => setDraft({ ...draft, propertyId })}
              />
            </Field>
            <Field label="Readiness state">
              <select
                value={draft.status}
                onChange={(e) => setDraft({ ...draft, status: e.target.value as Owner["status"] })}
              >
                {["New", "Review", "Ready"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            {(["agreement", "identity", "photos", "terms"] as const).map((k) => (
              <label className="ops-check" key={k}>
                <input
                  type="checkbox"
                  checked={draft[k]}
                  onChange={(e) => setDraft({ ...draft, [k]: e.target.checked })}
                />
                {k} checklist complete (training only)
              </label>
            ))}
          </div>
        )}
      </Editor>
      <Confirm
        open={Boolean(archive)}
        title="Archive training owner?"
        description="No external listing or contact is changed."
        onClose={() => setArchive(null)}
        onConfirm={() => {
          if (archive && dispatch({ type: "archive", collection: "owners", id: archive.id }))
            setArchive(null);
        }}
      />
    </>
  );
}
