import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Download,
  FileText,
  Inbox,
  KeyRound,
  ListChecks,
  Plus,
  Receipt,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { ApiError, api, apiBase } from "@/features/auth/api";
import {
  type CohortForm,
  type SettingsForm,
  cohortPayload,
  fundings,
  reportQuery,
  settingsPayload,
} from "@/features/admin/live/forms";
import {
  type Row,
  addDays,
  businessToday,
  eligibleQuote,
  inr,
  parsePaise,
  text,
  usePermissions,
  validDay,
} from "@/features/admin/live/commercial";
import {
  enquiryLoader,
  propertyLabel,
  staffLoader,
  useEnquiryLabels,
  useProperties,
  useStaffNames,
} from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  Check,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  LivePage,
  Loading,
  PropertySelect,
  Section,
  Table,
  Toolbar,
  SearchSelect,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

type Kind = "tasks" | "cohorts" | "settings" | "summary" | "reports";

export function LiveBusinessPage({ kind }: { kind: Kind }) {
  if (kind === "tasks") return <TasksPage />;
  if (kind === "cohorts") return <CohortsPage />;
  if (kind === "settings") return <SettingsPage />;
  if (kind === "reports") return <ReportsPage />;
  return <SummaryPage />;
}

function Shell({
  title,
  intro,
  error,
  notice,
  actions,
  onDismiss,
  children,
}: {
  title: string;
  intro: string;
  error: string;
  notice?: string | undefined;
  actions?: React.ReactNode;
  onDismiss?: (() => void) | undefined;
  children: React.ReactNode;
}) {
  return (
    <LivePage title={title} description={intro} actions={actions}>
      <Feedback error={error} notice={notice} onDismiss={onDismiss} />
      {children}
    </LivePage>
  );
}
const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

// ---------------------------------------------------------------- Dashboard
const kpis = [
  ["enquiries", "Open enquiries", "All unarchived enquiries"],
  ["activeBookings", "Active bookings", "Excluding cancelled"],
  ["completedTasks", "Completed tasks", "Status Done"],
  ["approvedCohorts", "Approved cohorts", "Approval granted"],
] as const;
const shortcuts = [
  ["/admin/enquiries", Inbox, "Enquiries", "Qualify, assign and progress the pipeline"],
  ["/admin/quotes", FileText, "Quotations", "Price stays from approved rates"],
  ["/admin/bookings", KeyRound, "Bookings", "Confirm, check in, extend or cancel"],
  ["/admin/invoices", Receipt, "Invoices & collections", "Issue documents and record the ledger"],
  ["/admin/tasks", ListChecks, "Tasks", "Assigned operational follow-ups"],
] as const;
function SummaryPage() {
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void api<Record<string, unknown>>("/reports/summary")
      .then(setSummary)
      .catch((e) => setError(message(e, "Unable to load the summary.")));
  }, []);
  return (
    <Shell title="Overview" intro="Live counts from server records." error={error}>
      {!summary && !error && <Loading label="Loading live counts…" />}
      {summary && (
        <div className="ops-metrics">
          {kpis.map(([key, label, note]) => (
            <div key={key}>
              <span>{label}</span>
              <strong>{text(summary[key] ?? 0)}</strong>
              <small>{note}</small>
            </div>
          ))}
        </div>
      )}
      <Section title="Go to work queues">
        <div className="ops-attention">
          {shortcuts.map(([to, Icon, label, note]) => (
            <Link key={to} to={to}>
              <Icon />
              <span>
                <strong>{label}</strong>
                <small>{note}</small>
              </span>
              <ArrowRight />
            </Link>
          ))}
        </div>
      </Section>
    </Shell>
  );
}

// ---------------------------------------------------------------- Tasks
interface TaskForm {
  id?: string;
  title: string;
  assigneeId: string;
  dueOn: string;
  priority: "High" | "Normal" | "Low";
  enquiryId: string;
  reason: string;
}
function TasksPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const staff = useStaffNames(can("accounts.list"));
  const [me, setMe] = useState<{ id: string; displayName: string } | null>(null);
  const [form, setForm] = useState<TaskForm | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      setRows(await api<Row[]>("/tasks"));
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load tasks."));
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void load();
    void api<{ user: { id: string; displayName: string } }>("/auth/company/session")
      .then((s) => setMe(s.user))
      .catch(() => undefined);
  }, [load]);
  const enquiryNames = useEnquiryLabels(
    [...rows.map((r) => r["enquiryId"]), ...(form?.enquiryId ? [form.enquiryId] : [])],
    can("enquiries.view"),
  );
  const assignees = [
    ...(me ? [{ id: me.id, displayName: `${me.displayName} (me)` }] : []),
    ...staff.filter((s) => s.id !== me?.id),
  ];
  const save = async () => {
    if (!form || busy) return;
    if (!form.title.trim()) return setError("Enter a task title.");
    if (!form.assigneeId) return setError("Select an assignee.");
    if (!validDay(form.dueOn)) return setError("Enter a valid due date.");
    setBusy(true);
    try {
      const body = {
        title: form.title.trim(),
        assigneeId: form.assigneeId,
        dueOn: form.dueOn,
        priority: form.priority,
        ...(form.enquiryId && { enquiryId: form.enquiryId }),
        ...(form.reason.trim() && { reason: form.reason.trim() }),
      };
      await api(form.id ? `/tasks/${form.id}` : "/tasks", form.id ? "PATCH" : "POST", body);
      setForm(null);
      setNotice("Task saved.");
      await load();
    } catch (e) {
      setError(message(e, "Unable to save task."));
    } finally {
      setBusy(false);
    }
  };
  const act = async (path: string, note: string) => {
    try {
      await api(path, "POST", {});
      setNotice(note);
      await load();
    } catch (e) {
      setError(message(e, "Action failed."));
    }
  };
  const openCreate = () => (
    setError(""),
    setForm({
      title: "",
      assigneeId: me?.id ?? "",
      dueOn: addDays(businessToday(), 1),
      priority: "Normal",
      enquiryId: "",
      reason: "",
    })
  );
  const nameOf = (id: unknown) =>
    assignees.find((a) => a.id === text(id))?.displayName ?? (id ? "Staff member" : "—");
  const enquiryOf = (id: unknown) => (id ? enquiryNames[text(id)] || "Linked enquiry" : "—");
  return (
    <Shell
      title="Tasks"
      intro="Assigned operational follow-ups. Assignees complete their own tasks."
      error={form ? "" : error}
      notice={notice}
      onDismiss={() => (setError(""), setNotice(""))}
      actions={
        can("tasks.manage") && (
          <Button onClick={openCreate}>
            <Plus /> Create task
          </Button>
        )
      }
    >
      {!loaded ? (
        <Loading label="Loading tasks…" />
      ) : !rows.length ? (
        <EmptyState
          title="No open tasks"
          description="Tasks created for enquiries and operations appear here."
          action={
            can("tasks.manage") && (
              <Button variant="outline" onClick={openCreate}>
                <Plus /> Create task
              </Button>
            )
          }
        />
      ) : (
        <Table headers={["Task", "Assignee", "Due", "Priority", "Status", ""]}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td>
                <Cell
                  primary={text(row["title"])}
                  secondary={`Enquiry: ${enquiryOf(row["enquiryId"])}`}
                />
              </td>
              <td>{nameOf(row["assigneeId"])}</td>
              <td className="ops-nowrap">{text(row["dueOn"])}</td>
              <td>
                <Badge>{text(row["priority"])}</Badge>
              </td>
              <td>
                <Badge>{text(row["status"])}</Badge>
              </td>
              <Actions>
                {text(row["status"]) === "Open" && text(row["assigneeId"]) === me?.id && (
                  <Button
                    size="sm"
                    onClick={() => void act(`/tasks/${row._id}/complete`, "Task completed.")}
                  >
                    Complete
                  </Button>
                )}
                {can("tasks.manage") && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => (
                        setError(""),
                        setForm({
                          id: row._id,
                          title: text(row["title"]),
                          assigneeId: text(row["assigneeId"]),
                          dueOn: text(row["dueOn"]),
                          priority: (text(row["priority"]) || "Normal") as TaskForm["priority"],
                          enquiryId: text(row["enquiryId"]),
                          reason: text(row["reason"]),
                        })
                      )}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void act(`/tasks/${row._id}/archive`, "Task archived.")}
                    >
                      Archive
                    </Button>
                  </>
                )}
              </Actions>
            </tr>
          ))}
        </Table>
      )}
      <FormDialog
        open={form !== null}
        title={form?.id ? "Edit task" : "Create task"}
        error={error}
        busy={busy}
        submitLabel="Save task"
        onClose={() => (setForm(null), setError(""))}
        onSubmit={() => void save()}
      >
        {form && (
          <FormGrid>
            <Field label="Title" wide>
              <Input
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                required
              />
            </Field>
            <Field label="Assignee">
              {can("accounts.list") ? (
                <SearchSelect
                  value={form.assigneeId}
                  onChange={(assigneeId) => setForm({ ...form, assigneeId })}
                  load={staffLoader}
                  selectedLabel={form.assigneeId ? nameOf(form.assigneeId) : ""}
                  placeholder="Select assignee"
                  searchPlaceholder="Search staff name or email"
                  emptyText="No active staff match."
                  label="Assignee"
                />
              ) : (
                <Choice
                  value={form.assigneeId}
                  onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
                >
                  <option value="">Select assignee</option>
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.displayName}
                    </option>
                  ))}
                </Choice>
              )}
            </Field>
            <Field label="Due on">
              <Input
                type="date"
                value={form.dueOn}
                onChange={(e) => setForm({ ...form, dueOn: e.target.value })}
              />
            </Field>
            <Field label="Priority">
              <Choice
                value={form.priority}
                onChange={(e) =>
                  setForm({ ...form, priority: e.target.value as TaskForm["priority"] })
                }
              >
                <option>High</option>
                <option>Normal</option>
                <option>Low</option>
              </Choice>
            </Field>
            <Field label="Linked enquiry (optional)">
              {can("enquiries.view") ? (
                <SearchSelect
                  value={form.enquiryId}
                  onChange={(enquiryId) => setForm({ ...form, enquiryId })}
                  load={enquiryLoader}
                  selectedLabel={form.enquiryId ? enquiryOf(form.enquiryId) : ""}
                  placeholder="None"
                  clearLabel="None"
                  searchPlaceholder="Search kind, channel, stage or ID"
                  emptyText="No enquiries match."
                  label="Linked enquiry"
                />
              ) : (
                <Input value={form.enquiryId ? "Linked enquiry" : "None"} disabled />
              )}
            </Field>
            <Field label="Note (optional)" wide>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </Shell>
  );
}

// ---------------------------------------------------------------- Cohorts
function CohortsPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const properties = useProperties(rows.map((r) => r["propertyId"]));
  const [quotes, setQuotes] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [form, setForm] = useState<CohortForm | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      setRows(await api<Row[]>("/cohorts"));
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load cohorts."));
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    void load();
    void Promise.all([
      api<{ units: Row[] }>("/units").then((r) => setUnits(r.units)),
      can("quotes.view") ? api<Row[]>("/quotes").then(setQuotes) : Promise.resolve(),
    ]).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
  const quotePropertyId = (q: Row) =>
    text(units.find((u) => u._id === text(q["unitId"]))?.["propertyId"]);
  const quoteOptions = quotes.filter(
    (q) => eligibleQuote(q) && (!form?.propertyId || quotePropertyId(q) === form.propertyId),
  );
  const save = async () => {
    if (!form || busy) return;
    const built = cohortPayload(form);
    if ("error" in built) return setError(built.error ?? "Invalid cohort.");
    setBusy(true);
    try {
      await api(
        form.id ? `/cohorts/${form.id}` : "/cohorts",
        form.id ? "PATCH" : "POST",
        built.payload,
      );
      setForm(null);
      setNotice("Cohort saved.");
      await load();
    } catch (e) {
      setError(message(e, "Unable to save cohort."));
    } finally {
      setBusy(false);
    }
  };
  const decide = async (id: string, decision: "approve" | "decline") => {
    try {
      await api(`/cohorts/${id}/${decision}`, "POST", {});
      setNotice(decision === "approve" ? "Cohort approved." : "Cohort declined.");
      await load();
    } catch (e) {
      setError(
        message(
          e,
          decision === "approve"
            ? "Approval needs an eligible approved quotation."
            : "Unable to decline.",
        ),
      );
    }
  };
  const propertyName = (id: unknown) =>
    text(properties.find((p) => p._id === text(id))?.["name"]) || "—";
  const openCreate = () => (
    setError(""),
    setForm({
      name: "",
      employer: "",
      propertyId: "",
      quoteId: "",
      checkIn: addDays(businessToday(), 7),
      checkOut: addDays(businessToday(), 14),
      members: "1",
      allowancePaise: "0",
      funding: "Employer",
    })
  );
  return (
    <Shell
      title="Relocation cohorts"
      intro="Employer group stays linked to approved quotations."
      error={form ? "" : error}
      notice={notice}
      onDismiss={() => (setError(""), setNotice(""))}
      actions={
        can("cohorts.manage") && (
          <Button onClick={openCreate}>
            <Plus /> Create cohort
          </Button>
        )
      }
    >
      {!loaded ? (
        <Loading label="Loading cohorts…" />
      ) : !rows.length ? (
        <EmptyState
          title="No relocation cohorts yet"
          description="Create a cohort for an employer group, then approve it against a quotation."
          action={
            can("cohorts.manage") && (
              <Button variant="outline" onClick={openCreate}>
                <Plus /> Create cohort
              </Button>
            )
          }
        />
      ) : (
        <Table headers={["Cohort", "Property", "Stay", "Members", "Allowance", "Approval", ""]}>
          {rows.map((row) => {
            const requested = text(row["approval"]) === "Requested";
            return (
              <tr key={row._id}>
                <td>
                  <Cell primary={text(row["name"])} secondary={text(row["employer"])} />
                </td>
                <td>{propertyName(row["propertyId"])}</td>
                <td className="ops-nowrap">
                  {text(row["checkIn"])} → {text(row["checkOut"])}
                </td>
                <td className="ops-num">{text(row["members"])}</td>
                <td className="ops-num">
                  <Cell primary={inr(row["allowancePaise"])} secondary={text(row["funding"])} />
                </td>
                <td>
                  <Badge>{text(row["approval"])}</Badge>
                </td>
                <Actions>
                  {requested && can("cohorts.manage") && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => (
                          setError(""),
                          setForm({
                            id: row._id,
                            name: text(row["name"]),
                            employer: text(row["employer"]),
                            propertyId: text(row["propertyId"]),
                            quoteId: text(row["quoteId"]),
                            checkIn: text(row["checkIn"]),
                            checkOut: text(row["checkOut"]),
                            members: text(row["members"]),
                            allowancePaise: text(row["allowancePaise"]),
                            funding: (text(row["funding"]) || "Employer") as CohortForm["funding"],
                          })
                        )}
                      >
                        Edit
                      </Button>
                      <Button size="sm" onClick={() => void decide(row._id, "approve")}>
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => void decide(row._id, "decline")}
                      >
                        Decline
                      </Button>
                    </>
                  )}
                </Actions>
              </tr>
            );
          })}
        </Table>
      )}
      <FormDialog
        open={form !== null}
        wide
        title={form?.id ? "Edit cohort" : "Create cohort"}
        description="Approval needs an eligible approved quotation for the same property."
        error={error}
        busy={busy}
        submitLabel="Save cohort"
        onClose={() => (setForm(null), setError(""))}
        onSubmit={() => void save()}
      >
        {form && (
          <>
            <FormGrid>
              <Field label="Cohort name">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="Employer">
                <Input
                  value={form.employer}
                  onChange={(e) => setForm({ ...form, employer: e.target.value })}
                />
              </Field>
              <Field label="Property">
                <PropertySelect
                  properties={properties}
                  value={form.propertyId}
                  placeholder="Not selected"
                  onChange={(propertyId) => setForm({ ...form, propertyId, quoteId: "" })}
                />
              </Field>
              <Field label="Approved quotation (required for approval)">
                <Choice
                  value={form.quoteId}
                  onChange={(e) => setForm({ ...form, quoteId: e.target.value })}
                >
                  <option value="">Not selected</option>
                  {quoteOptions.map((q) => (
                    <option key={q._id} value={q._id}>
                      {text(q["seriesNumber"])} v{text(q["version"])} · {text(q["checkIn"])} →{" "}
                      {text(q["checkOut"])}
                    </option>
                  ))}
                </Choice>
              </Field>
            </FormGrid>
            <FormGrid columns={4}>
              <Field label="Check-in">
                <Input
                  type="date"
                  value={form.checkIn}
                  onChange={(e) => setForm({ ...form, checkIn: e.target.value })}
                />
              </Field>
              <Field label="Check-out">
                <Input
                  type="date"
                  value={form.checkOut}
                  onChange={(e) => setForm({ ...form, checkOut: e.target.value })}
                />
              </Field>
              <Field label="Members">
                <Input
                  type="number"
                  min={1}
                  value={form.members}
                  onChange={(e) => setForm({ ...form, members: e.target.value })}
                />
              </Field>
              <Field label="Funding">
                <Choice
                  value={form.funding}
                  onChange={(e) =>
                    setForm({ ...form, funding: e.target.value as CohortForm["funding"] })
                  }
                >
                  {fundings.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Choice>
              </Field>
              <Field label="Allowance (paise)">
                <Input
                  inputMode="numeric"
                  value={form.allowancePaise}
                  onChange={(e) => setForm({ ...form, allowancePaise: e.target.value })}
                />
              </Field>
            </FormGrid>
          </>
        )}
      </FormDialog>
    </Shell>
  );
}

// ---------------------------------------------------------------- Settings
function SettingsPage() {
  const can = usePermissions();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [editor, setEditor] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const [s, session] = await Promise.all([
        api<Record<string, unknown> | null>("/settings"),
        api<{ user: { role: string } }>("/auth/company/session"),
      ]);
      // Only Super Admin may update settings (server enforced).
      setEditor(session.user.role === "Super Admin");
      const hours = (s?.["hours"] ?? {}) as Record<string, unknown>;
      const finance = (s?.["finance"] ?? {}) as Record<string, unknown>;
      const issuer = (finance["issuer"] ?? {}) as Record<string, unknown>;
      setForm({
        zones: ((s?.["zones"] as string[] | undefined) ?? []).join(", "),
        open: text(hours["open"]) || "09:00",
        close: text(hours["close"]) || "18:00",
        routingPhone: text(s?.["routingPhone"]),
        entity: text(issuer["entity"]),
        gstin: text(issuer["gstin"]),
        address: text(issuer["address"]),
        issuerVerified: issuer["verified"] === true,
        paymentInstruction: text(finance["paymentInstruction"]),
        paymentVerified: finance["paymentVerified"] === true,
      });
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load settings."));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    if (!form || busy) return;
    const built = settingsPayload(form);
    if ("error" in built) return setError(built.error ?? "Invalid settings.");
    setBusy(true);
    try {
      await api("/settings", "PATCH", built.payload);
      setNotice("Settings saved.");
      await load();
    } catch (e) {
      setError(message(e, "Unable to save settings."));
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof SettingsForm, label: string, type = "text", wide = false) =>
    form && (
      <Field label={label} wide={wide}>
        <Input
          type={type}
          value={String(form[key])}
          disabled={!editor}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      </Field>
    );
  const check = (key: "issuerVerified" | "paymentVerified", label: string) =>
    form && (
      <Check
        label={label}
        checked={form[key]}
        disabled={!editor}
        onChange={(checked) => setForm({ ...form, [key]: checked })}
      />
    );
  return (
    <Shell
      title="Settings"
      intro={
        editor
          ? "Operational and finance configuration. Only Super Admin can change settings."
          : "Read-only: only Super Admin can change settings."
      }
      error={error}
      notice={notice}
      onDismiss={() => (setError(""), setNotice(""))}
      actions={
        editor &&
        form && (
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "Saving…" : "Save settings"}
          </Button>
        )
      }
    >
      {!form && !error && <Loading label="Loading settings…" />}
      {form && can("settings.view") && (
        <div className="ops-settings" aria-label="Settings">
          <Section title="Operations" description="Service zones, hours and routing.">
            <div className="ops-panel">
              <FormGrid columns={3}>
                {field("zones", "Zones (comma separated)", "text", true)}
                {field("open", "Opening time", "time")}
                {field("close", "Closing time", "time")}
                {editor && field("routingPhone", "Routing phone (E.164)")}
              </FormGrid>
            </div>
          </Section>
          <Section
            title="Finance"
            description="Issuer details printed on documents and the customer payment instruction."
          >
            <div className="ops-panel">
              <FormGrid>
                {field("entity", "Issuer entity")}
                {editor && field("gstin", "Issuer GSTIN (approved registration only)")}
                {editor && field("address", "Issuer address", "text", true)}
                {editor && (
                  <Field label="Payment instruction" wide>
                    <textarea
                      value={form.paymentInstruction}
                      onChange={(e) => setForm({ ...form, paymentInstruction: e.target.value })}
                    />
                  </Field>
                )}
              </FormGrid>
              <div className="ops-check-row">
                {check("issuerVerified", "Issuer details verified")}
                {check("paymentVerified", "Payment instruction verified")}
              </div>
            </div>
          </Section>
        </div>
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------- Reports
const reportKinds = [
  "enquiries",
  "inventory",
  "occupancy",
  "bookings",
  "finance",
  "tasks",
  "cohorts",
] as const;
function ReportsPage() {
  const [kind, setKind] = useState<string>("enquiries");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rangeError =
    (from && !validDay(from)) || (to && !validDay(to)) || (from && to && from >= to);
  const load = useCallback(async () => {
    if (rangeError) return setError("Choose a valid date range (from before to).");
    try {
      setReport(await api<Record<string, unknown>>(reportQuery(kind, from, to, "json")));
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load the report."));
    }
  }, [kind, from, to, rangeError]);
  useEffect(() => {
    void load();
  }, [load]);
  /** Authenticated CSV download using the session cookie; no unauthenticated window.open. */
  const download = async () => {
    if (rangeError || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`${apiBase()}${reportQuery(kind, from, to, "csv")}`, {
        credentials: "include",
      });
      if (!response.ok) throw new ApiError(response.status, "Unable to export the report.");
      const disposition = response.headers.get("content-disposition") ?? "";
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `xplore-${kind}-report.csv`;
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(message(e, "Unable to export the report."));
    } finally {
      setBusy(false);
    }
  };
  const rows = (report?.["rows"] as Record<string, unknown>[] | undefined) ?? [];
  const metrics = (report?.["metrics"] as Record<string, unknown> | undefined) ?? {};
  const properties = useProperties(rows.map((r) => r["propertyId"]));
  const hidden = ["_id", "revision", "updatedAt", "contact", "preferences", "archived"];
  // Internal references are not meaningful in a report; property links are shown by name.
  const columns = Object.keys(rows[0] ?? {})
    .filter((k) => !hidden.includes(k) && (k === "propertyId" || !/Id$|Digest$|Key$/.test(k)))
    .slice(0, 8);
  const cell = (v: unknown, k: string) => {
    if (typeof v === "object" && v !== null) return "…";
    if (k.endsWith("Paise")) return inr(v);
    if (k === "propertyId") return propertyLabel(properties, v) || "—";
    const value = text(v);
    return /^\d{4}-\d{2}-\d{2}T/.test(value) ? value.slice(0, 16).replace("T", " ") : value || "—";
  };
  const human = (k: string) =>
    k
      .replace(/Paise$/, "")
      .replace(/^propertyId$/, "property")
      .replace(/([A-Z])/g, " $1")
      .replace(/^./, (c) => c.toUpperCase());
  return (
    <Shell
      title="Reports"
      intro="Live report data. Dates filter by record creation; the end date is exclusive."
      error={error}
      onDismiss={() => setError("")}
      actions={
        <Button
          variant="outline"
          disabled={busy || Boolean(rangeError)}
          onClick={() => void download()}
        >
          <Download /> {busy ? "Preparing…" : "Download CSV"}
        </Button>
      }
    >
      <Toolbar>
        <label>
          Report
          <Choice value={kind} onChange={(e) => setKind(e.target.value)}>
            {reportKinds.map((v) => (
              <option key={v} value={v}>
                {human(v)}
              </option>
            ))}
          </Choice>
        </label>
        <label>
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </Toolbar>
      {!report && !error ? (
        <Loading label="Loading report…" />
      ) : report ? (
        <>
          <div className="ops-metrics ops-report-metrics">
            <div>
              <span>Records</span>
              <strong>{text(report["count"])}</strong>
              <small>{human(kind)} in range</small>
            </div>
            {Object.entries(metrics).map(([k, v]) => (
              <div key={k}>
                <span>{human(k)}</span>
                <strong>{k.endsWith("Paise") ? inr(v) : text(v)}</strong>
                <small>{k.endsWith("Paise") ? "Amount" : "Count"}</small>
              </div>
            ))}
          </div>
          {!rows.length ? (
            <EmptyState
              title="No records in this range"
              description="Change the report or dates to see matching records."
            />
          ) : (
            <>
              <Table headers={columns.map(human)}>
                {rows.slice(0, 200).map((row, i) => (
                  <tr key={text(row["_id"]) || i}>
                    {columns.map((k) => (
                      <td key={k} className={k.endsWith("Paise") ? "ops-num" : undefined}>
                        {cell(row[k], k)}
                      </td>
                    ))}
                  </tr>
                ))}
              </Table>
              {rows.length > 200 && (
                <p className="ops-note mt-3">
                  Showing the first 200 rows; download the CSV for all rows.
                </p>
              )}
            </>
          )}
        </>
      ) : null}
    </Shell>
  );
}
