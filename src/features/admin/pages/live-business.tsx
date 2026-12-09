import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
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
  children,
}: {
  title: string;
  intro: string;
  error: string;
  notice?: string;
  children: React.ReactNode;
}) {
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>{title}</h1>
      <p>{intro}</p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {children}
    </main>
  );
}
const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

// ---------------------------------------------------------------- Dashboard
const kpis = [
  ["enquiries", "Open enquiries"],
  ["activeBookings", "Active bookings"],
  ["completedTasks", "Completed tasks"],
  ["approvedCohorts", "Approved cohorts"],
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
      {!summary && !error && <p role="status">Loading…</p>}
      {summary && (
        <div className="framed-tool">
          {kpis.map(([key, label]) => (
            <article key={key} className="ops-row-actions">
              <strong>{text(summary[key] ?? 0)}</strong>
              <small>{label}</small>
            </article>
          ))}
        </div>
      )}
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
  const [staff, setStaff] = useState<Array<{ id: string; displayName: string; role: string }>>([]);
  const [enquiries, setEnquiries] = useState<Row[]>([]);
  const [me, setMe] = useState<{ id: string; displayName: string } | null>(null);
  const [form, setForm] = useState<TaskForm | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setRows(await api<Row[]>("/tasks"));
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load tasks."));
    }
  }, []);
  useEffect(() => {
    void load();
    void api<{ user: { id: string; displayName: string } }>("/auth/company/session")
      .then((s) => setMe(s.user))
      .catch(() => undefined);
    if (can("accounts.list"))
      void api<{ users: Array<{ id: string; displayName: string; role: string; status: string }> }>(
        "/staff/users",
      )
        .then((r) =>
          setStaff(r.users.filter((u) => u.status === "Active" && u.role !== "Property Owner")),
        )
        .catch(() => undefined);
    if (can("enquiries.view"))
      void api<{ enquiries: Row[] }>("/staff/enquiries")
        .then((r) => setEnquiries(r.enquiries))
        .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);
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
  return (
    <Shell title="Tasks" intro="Assigned operational follow-ups." error={error} notice={notice}>
      {can("tasks.manage") && !form && (
        <Button
          onClick={() =>
            setForm({
              title: "",
              assigneeId: me?.id ?? "",
              dueOn: addDays(businessToday(), 1),
              priority: "Normal",
              enquiryId: "",
              reason: "",
            })
          }
        >
          Create task
        </Button>
      )}
      {form && (
        <section className="framed-tool profile-form" aria-label="Task">
          <label className="field-label">
            Title
            <Input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
          </label>
          <label className="field-label">
            Assignee
            <select
              value={form.assigneeId}
              onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
            >
              <option value="">Select assignee</option>
              {assignees.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.displayName}
                </option>
              ))}
              {form.assigneeId && !assignees.some((s) => s.id === form.assigneeId) && (
                <option value={form.assigneeId}>Current assignee</option>
              )}
            </select>
          </label>
          <label className="field-label">
            Due on
            <Input
              type="date"
              value={form.dueOn}
              onChange={(e) => setForm({ ...form, dueOn: e.target.value })}
            />
          </label>
          <label className="field-label">
            Priority
            <select
              value={form.priority}
              onChange={(e) =>
                setForm({ ...form, priority: e.target.value as TaskForm["priority"] })
              }
            >
              <option>High</option>
              <option>Normal</option>
              <option>Low</option>
            </select>
          </label>
          <label className="field-label">
            Linked enquiry (optional)
            <select
              value={form.enquiryId}
              onChange={(e) => setForm({ ...form, enquiryId: e.target.value })}
            >
              <option value="">None</option>
              {enquiries.map((x) => (
                <option key={x._id} value={x._id}>
                  {text(x["alias"]) || x._id}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Note (optional)
            <Input
              value={form.reason}
              onChange={(e) => setForm({ ...form, reason: e.target.value })}
            />
          </label>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void save()}>
              Save task
            </Button>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}
      {!rows.length ? (
        <p>No open tasks.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => (
            <article key={row._id} className="ops-row-actions">
              <div>
                <strong>{text(row["title"])}</strong>
                <small>
                  {text(row["status"])} · {text(row["priority"])} · due {text(row["dueOn"])}
                  {text(row["assigneeId"]) === me?.id ? " · assigned to me" : ""}
                </small>
              </div>
              {text(row["status"]) === "Open" && text(row["assigneeId"]) === me?.id && (
                <Button
                  variant="outline"
                  onClick={() => void act(`/tasks/${row._id}/complete`, "Task completed.")}
                >
                  Complete
                </Button>
              )}
              {can("tasks.manage") && (
                <>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setForm({
                        id: row._id,
                        title: text(row["title"]),
                        assigneeId: text(row["assigneeId"]),
                        dueOn: text(row["dueOn"]),
                        priority: (text(row["priority"]) || "Normal") as TaskForm["priority"],
                        enquiryId: text(row["enquiryId"]),
                        reason: text(row["reason"]),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void act(`/tasks/${row._id}/archive`, "Task archived.")}
                  >
                    Archive
                  </Button>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </Shell>
  );
}

// ---------------------------------------------------------------- Cohorts
function CohortsPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [properties, setProperties] = useState<Row[]>([]);
  const [quotes, setQuotes] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [form, setForm] = useState<CohortForm | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setRows(await api<Row[]>("/cohorts"));
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load cohorts."));
    }
  }, []);
  useEffect(() => {
    void load();
    void Promise.all([
      api<{ properties: Row[] }>("/properties").then((r) => setProperties(r.properties)),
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
  return (
    <Shell
      title="Relocation cohorts"
      intro="Employer group stays linked to approved quotations."
      error={error}
      notice={notice}
    >
      {can("cohorts.manage") && !form && (
        <Button
          onClick={() =>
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
          }
        >
          Create cohort
        </Button>
      )}
      {form && (
        <section className="framed-tool profile-form" aria-label="Cohort">
          <label className="field-label">
            Cohort name
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="field-label">
            Employer
            <Input
              value={form.employer}
              onChange={(e) => setForm({ ...form, employer: e.target.value })}
            />
          </label>
          <label className="field-label">
            Property
            <select
              value={form.propertyId}
              onChange={(e) => setForm({ ...form, propertyId: e.target.value, quoteId: "" })}
            >
              <option value="">Not selected</option>
              {properties.map((p) => (
                <option key={p._id} value={p._id}>
                  {text(p["name"])}
                </option>
              ))}
            </select>
          </label>
          <label className="field-label">
            Approved quotation (required for approval)
            <select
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
            </select>
          </label>
          <div className="hero-actions">
            <label className="field-label">
              Check-in
              <Input
                type="date"
                value={form.checkIn}
                onChange={(e) => setForm({ ...form, checkIn: e.target.value })}
              />
            </label>
            <label className="field-label">
              Check-out
              <Input
                type="date"
                value={form.checkOut}
                onChange={(e) => setForm({ ...form, checkOut: e.target.value })}
              />
            </label>
            <label className="field-label">
              Members (head count)
              <Input
                type="number"
                min={1}
                value={form.members}
                onChange={(e) => setForm({ ...form, members: e.target.value })}
              />
            </label>
          </div>
          <div className="hero-actions">
            <label className="field-label">
              Allowance (paise)
              <Input
                inputMode="numeric"
                value={form.allowancePaise}
                onChange={(e) => setForm({ ...form, allowancePaise: e.target.value })}
              />
            </label>
            <label className="field-label">
              Funding
              <select
                value={form.funding}
                onChange={(e) =>
                  setForm({ ...form, funding: e.target.value as CohortForm["funding"] })
                }
              >
                {fundings.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void save()}>
              Save cohort
            </Button>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}
      {!rows.length ? (
        <p>No cohorts yet.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => {
            const requested = text(row["approval"]) === "Requested";
            return (
              <article key={row._id} className="ops-row-actions">
                <div>
                  <strong>
                    {text(row["name"])} · {text(row["employer"])}
                  </strong>
                  <small>
                    {text(row["approval"])} · {propertyName(row["propertyId"])} ·{" "}
                    {text(row["checkIn"])} → {text(row["checkOut"])} · {text(row["members"])}{" "}
                    members · allowance {inr(row["allowancePaise"])} · {text(row["funding"])}
                  </small>
                </div>
                {requested && can("cohorts.manage") && (
                  <>
                    <Button
                      variant="outline"
                      onClick={() =>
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
                      }
                    >
                      Edit
                    </Button>
                    <Button variant="outline" onClick={() => void decide(row._id, "approve")}>
                      Approve
                    </Button>
                    <Button variant="outline" onClick={() => void decide(row._id, "decline")}>
                      Decline
                    </Button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      )}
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
  const field = (key: keyof SettingsForm, label: string, type = "text") =>
    form && (
      <label className="field-label">
        {label}
        <Input
          type={type}
          value={String(form[key])}
          disabled={!editor}
          onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        />
      </label>
    );
  const check = (key: "issuerVerified" | "paymentVerified", label: string) =>
    form && (
      <label className="field-label">
        <input
          type="checkbox"
          checked={form[key]}
          disabled={!editor}
          onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
        />{" "}
        {label}
      </label>
    );
  return (
    <Shell
      title="Settings"
      intro={
        editor
          ? "Operational and finance configuration (Super Admin)."
          : "Read-only: only Super Admin can change settings."
      }
      error={error}
      notice={notice}
    >
      {!form && !error && <p role="status">Loading…</p>}
      {form && can("settings.view") && (
        <section className="framed-tool profile-form" aria-label="Settings">
          <h2>Operations</h2>
          {field("zones", "Zones (comma separated)")}
          <div className="hero-actions">
            {field("open", "Opening time", "time")}
            {field("close", "Closing time", "time")}
          </div>
          {editor && field("routingPhone", "Operational routing phone (E.164)")}
          <h2>Finance</h2>
          {field("entity", "Issuer entity")}
          {editor && field("gstin", "Issuer GSTIN (approved registration only)")}
          {editor && field("address", "Issuer address")}
          {check("issuerVerified", "Issuer details verified")}
          {editor && (
            <label className="field-label">
              Payment instruction
              <textarea
                value={form.paymentInstruction}
                onChange={(e) => setForm({ ...form, paymentInstruction: e.target.value })}
              />
            </label>
          )}
          {check("paymentVerified", "Payment instruction verified")}
          {editor && (
            <Button disabled={busy} onClick={() => void save()}>
              Save settings
            </Button>
          )}
        </section>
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
  return (
    <Shell
      title="Reports"
      intro="Live report data; dates filter by record creation (to is exclusive)."
      error={error}
    >
      <div className="hero-actions">
        <label className="field-label">
          Report
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            {reportKinds.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="field-label">
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button variant="outline" disabled={busy} onClick={() => void download()}>
          Download CSV
        </Button>
      </div>
      {report && (
        <section className="framed-tool" aria-label="Report">
          <p>
            {text(report["count"])} records
            {Object.entries(metrics).map(
              ([k, v]) => ` · ${k}: ${k.endsWith("Paise") ? inr(v) : text(v)}`,
            )}
          </p>
          {rows.slice(0, 200).map((row, i) => (
            <p key={text(row["_id"]) || i}>
              {Object.entries(row)
                .filter(
                  ([k]) => !["_id", "revision", "updatedAt", "contact", "preferences"].includes(k),
                )
                .slice(0, 8)
                .map(([k, v]) => `${k}: ${typeof v === "object" && v !== null ? "…" : text(v)}`)
                .join(" · ")}
            </p>
          ))}
          {rows.length > 200 && <p>Showing the first 200 rows; download the CSV for all rows.</p>}
        </section>
      )}
    </Shell>
  );
}
