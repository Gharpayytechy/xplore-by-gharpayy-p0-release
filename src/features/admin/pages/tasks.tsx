import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  ActionIcon,
  Confirm,
  CreateButton,
  Editor,
  Empty,
  Field,
  OperatorSelect,
  PageHeading,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import type { Task } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { id } from "@/lib/record-id";
import { today } from "@/lib/stay-dates";
import { Archive, Check, Pencil } from "lucide-react";
import { useState } from "react";

export function TasksPage() {
  const { w, filters, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Task | null>(null);
  const [archive, setArchive] = useState<Task | null>(null);
  const rows = w.tasks.filter(
    (t) =>
      !t.archived &&
      (!filters.from || t.due >= filters.from) &&
      (!filters.to || t.due <= filters.to) &&
      `${t.title} ${t.owner} ${t.reason}`.toLowerCase().includes(filters.query.toLowerCase()),
  );
  return (
    <>
      <PageHeading
        eyebrow="SLA & HANDOFFS"
        title="Tasks"
        description="Assignment, due dates, exception reasons and local follow-through."
        action={
          <CreateButton
            label="Add task"
            onClick={() =>
              setDraft({
                id: id("task"),
                archived: false,
                title: "",
                enquiryId: "",
                owner: w.settings.team[0] ?? "",
                due: today(),
                priority: "Normal",
                status: "Open",
                reason: "",
              })
            }
          />
        }
      />
      <Toolbar />
      {rows.length ? (
        <Table
          headers={["Action", "Assigned / linked enquiry", "Due / priority", "Status", "Controls"]}
        >
          {rows.map((t) => (
            <tr key={t.id}>
              <td>
                <strong>{t.title}</strong>
                <small>{t.reason || "No exception noted"}</small>
              </td>
              <td>
                {t.owner}
                <small>{w.enquiries.find((e) => e.id === t.enquiryId)?.alias ?? "Unlinked"}</small>
              </td>
              <td>
                {t.due}
                <small>
                  {t.priority} {t.status === "Open" && t.due < today() ? "· Overdue" : ""}
                </small>
              </td>
              <td>
                <Status>{t.status}</Status>
              </td>
              <td>
                <ActionIcon
                  title={`Edit task ${t.title}`}
                  onClick={() => setDraft(structuredClone(t))}
                >
                  <Pencil />
                </ActionIcon>
                <ActionIcon
                  title={`Complete task ${t.title}`}
                  disabled={t.status === "Done"}
                  onClick={() => dispatch({ type: "task", value: { ...t, status: "Done" } })}
                >
                  <Check />
                </ActionIcon>
                <ActionIcon title={`Archive task ${t.title}`} onClick={() => setArchive(t)}>
                  <Archive />
                </ActionIcon>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No matching tasks" />
      )}
      <Editor
        open={Boolean(draft)}
        title="Task / follow-up"
        onClose={() => setDraft(null)}
        onSave={() => {
          if (draft && dispatch({ type: "task", value: draft })) setDraft(null);
        }}
      >
        {draft && (
          <div className="ops-form-grid">
            <Field label="Task title">
              <Input
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </Field>
            <Field label="Assigned operator">
              <OperatorSelect
                value={draft.owner}
                onChange={(owner) => setDraft({ ...draft, owner })}
              />
            </Field>
            <Field label="SLA due date">
              <Input
                type="date"
                value={draft.due}
                onChange={(e) => setDraft({ ...draft, due: e.target.value })}
              />
            </Field>
            <Field label="Priority">
              <select
                value={draft.priority}
                onChange={(e) =>
                  setDraft({ ...draft, priority: e.target.value as Task["priority"] })
                }
              >
                {["High", "Normal", "Low"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </Field>
            <Field label="Linked enquiry">
              <select
                value={draft.enquiryId}
                onChange={(e) => setDraft({ ...draft, enquiryId: e.target.value })}
              >
                <option value="">None</option>
                {w.enquiries
                  .filter((e) => !e.archived)
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.alias}
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Handoff / exception reason">
              <Textarea
                value={draft.reason}
                onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
              />
            </Field>
          </div>
        )}
      </Editor>
      <Confirm
        open={Boolean(archive)}
        title="Archive task?"
        description="This local training task remains in archive history."
        onClose={() => setArchive(null)}
        onConfirm={() => {
          if (archive && dispatch({ type: "archive", collection: "tasks", id: archive.id }))
            setArchive(null);
        }}
      />
    </>
  );
}
