import { Input } from "@/components/ui/input";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  ActionIcon,
  CreateButton,
  Editor,
  Empty,
  Field,
  Money,
  PageHeading,
  PropertySelect,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import type { Cohort } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { id } from "@/lib/record-id";
import { addNights, nights, today } from "@/lib/stay-dates";
import { Archive, Pencil } from "lucide-react";
import { useState } from "react";

export function RelocationPage() {
  const { w, filters, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Cohort | null>(null);
  const rows = w.cohorts.filter(
    (c) =>
      !c.archived &&
      (!filters.from || c.from >= filters.from) &&
      (!filters.to || c.from <= filters.to) &&
      (!filters.property || c.propertyId === filters.property) &&
      `${c.name} ${c.employer}`.toLowerCase().includes(filters.query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        eyebrow="EMPLOYER REQUESTS"
        title="Relocation"
        description="14-night defaults, synthetic cohorts, funding and local approval states."
        action={
          <CreateButton
            label="Create cohort"
            onClick={() =>
              setDraft({
                id: id("cohort"),
                archived: false,
                name: "",
                employer: "",
                propertyId: "",
                from: today(),
                to: addNights(today(), 14),
                members: 1,
                allowance: 0,
                funding: "Employer",
                approval: "Requested",
                quoteId: "",
              })
            }
          />
        }
      />
      <Toolbar />
      {rows.length ? (
        <Table
          headers={[
            "Cohort / employer",
            "Dates / members",
            "Funding / allowance",
            "Linked quote",
            "Approval",
            "Edit",
          ]}
        >
          {rows.map((c) => (
            <tr key={c.id}>
              <td>
                <strong>{c.name}</strong>
                <small>{c.employer}</small>
              </td>
              <td>
                {c.from} → {c.to}
                <small>
                  {nights(c.from, c.to)} nights · {c.members} member(s)
                </small>
              </td>
              <td>
                {c.funding}
                <small>
                  <Money value={c.allowance} />
                </small>
              </td>
              <td>
                {w.quotes.find((q) => q.id === c.quoteId)
                  ? `Version ${w.quotes.find((q) => q.id === c.quoteId)?.version}`
                  : "Unknown"}
              </td>
              <td>
                <Status>{c.approval} locally</Status>
              </td>
              <td>
                <ActionIcon
                  title={`Edit cohort ${c.name}`}
                  onClick={() => setDraft(structuredClone(c))}
                >
                  <Pencil />
                </ActionIcon>
                <ActionIcon
                  title={`Archive cohort ${c.name}`}
                  onClick={() => setDraft({ ...c, archived: true })}
                >
                  <Archive />
                </ActionIcon>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No employer training requests" />
      )}
      <Editor
        open={Boolean(draft)}
        title="Relocation cohort"
        onClose={() => setDraft(null)}
        onSave={() => {
          if (draft && dispatch({ type: "cohort", value: draft })) setDraft(null);
        }}
      >
        {draft && (
          <div className="ops-form-grid">
            <Field label="Synthetic cohort name">
              <Input
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </Field>
            <Field label="Synthetic employer alias">
              <Input
                value={draft.employer}
                onChange={(e) => setDraft({ ...draft, employer: e.target.value })}
              />
            </Field>
            <Field label="Property">
              <PropertySelect
                value={draft.propertyId}
                onChange={(propertyId) => setDraft({ ...draft, propertyId })}
              />
            </Field>
            <Field label="Arrival">
              <Input
                type="date"
                value={draft.from}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    from: e.target.value,
                    to: addNights(e.target.value, nights(draft.from, draft.to) || 14),
                  })
                }
              />
            </Field>
            <Field label="Duration (5–28 nights)">
              <Input
                type="number"
                min="5"
                max="28"
                value={nights(draft.from, draft.to)}
                onChange={(e) =>
                  setDraft({ ...draft, to: addNights(draft.from, Number(e.target.value)) })
                }
              />
              <small>1 month = 28 nights</small>
            </Field>
            <Field label="Members">
              <Input
                type="number"
                min="1"
                value={draft.members}
                onChange={(e) => setDraft({ ...draft, members: Number(e.target.value) })}
              />
            </Field>
            <Field label="Allowance INR">
              <Input
                type="number"
                min="0"
                value={draft.allowance}
                onChange={(e) => setDraft({ ...draft, allowance: Number(e.target.value) })}
              />
            </Field>
            <Field label="Funding">
              <select
                value={draft.funding}
                onChange={(e) =>
                  setDraft({ ...draft, funding: e.target.value as Cohort["funding"] })
                }
              >
                {["Employer", "Allowance", "Employee"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Linked local quote">
              <select
                value={draft.quoteId}
                onChange={(e) => setDraft({ ...draft, quoteId: e.target.value })}
              >
                <option value="">No quote</option>
                {w.quotes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {w.enquiries.find((e) => e.id === q.enquiryId)?.alias} v{q.version}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Local approval">
              <select
                value={draft.approval}
                onChange={(e) =>
                  setDraft({ ...draft, approval: e.target.value as Cohort["approval"] })
                }
              >
                {["Requested", "Approved", "Declined"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </Editor>
    </>
  );
}
