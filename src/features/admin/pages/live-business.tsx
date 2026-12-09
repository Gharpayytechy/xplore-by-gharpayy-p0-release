import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
export function LiveBusinessPage({
  kind,
}: {
  kind: "tasks" | "cohorts" | "settings" | "summary" | "reports";
}) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [reportKind, setReportKind] = useState("enquiries");
  const endpoint =
    kind === "summary"
      ? "/reports/summary"
      : kind === "reports"
        ? `/reports/${reportKind}?format=json${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`
        : `/${kind}`;
  const load = useCallback(async () => {
    try {
      const result = await api<unknown>(endpoint);
      setRows(Array.isArray(result) ? result : [result as Record<string, unknown>]);
      setError("");
      setStatus("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load live records.");
      setStatus("");
    }
  }, [endpoint]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async (path: string, body: Record<string, unknown>) => {
    try {
      await api(path, path.startsWith("/tasks/") ? "PATCH" : "POST", body);
      setDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to save record.");
    }
  };
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>{kind}</h1>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {status && <p>{status}</p>}
      {kind === "tasks" && (
        <Button onClick={() => setDraft({ title: "", priority: "Normal", dueOn: "" })}>
          Create task
        </Button>
      )}
      {kind === "cohorts" && (
        <Button
          onClick={() =>
            setDraft({
              name: "",
              employer: "",
              propertyId: "",
              quoteId: "",
              checkIn: "",
              checkOut: "",
              members: "",
              allowancePaise: "0",
              funding: "",
            })
          }
        >
          Create cohort
        </Button>
      )}
      {kind === "reports" && (
        <div className="hero-actions">
          <select value={reportKind} onChange={(e) => setReportKind(e.target.value)}>
            {["enquiries", "inventory", "occupancy", "bookings", "finance", "tasks", "cohorts"].map(
              (v) => (
                <option key={v}>{v}</option>
              ),
            )}
          </select>
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Button onClick={() => void load()}>Filter</Button>
          <Button
            variant="outline"
            onClick={() =>
              window.open(
                `/api/v1/reports/${reportKind}?format=csv${from ? `&from=${from}` : ""}${to ? `&to=${to}` : ""}`,
                "_blank",
              )
            }
          >
            Download CSV
          </Button>
        </div>
      )}
      {kind === "settings" && rows[0] && (
        <section className="framed-tool profile-form">
          <label className="field-label">
            Zones (comma separated)
            <Input
              value={String(rows[0]["zones"] ?? "")}
              onChange={(e) => setDraft({ ...(draft ?? {}), zones: e.target.value })}
            />
          </label>
          <label className="field-label">
            Opening time
            <Input
              value={String(
                (rows[0]!["hours"] as Record<string, unknown> | undefined)?.["open"] ?? "09:00",
              )}
              onChange={(e) => setDraft({ ...(draft ?? {}), open: e.target.value })}
            />
          </label>
          <label className="field-label">
            Closing time
            <Input
              value={String(
                (rows[0]!["hours"] as Record<string, unknown> | undefined)?.["close"] ?? "18:00",
              )}
              onChange={(e) => setDraft({ ...(draft ?? {}), close: e.target.value })}
            />
          </label>
          <Button
            onClick={() =>
              void api("/settings", "PATCH", {
                zones: String(draft?.["zones"] ?? rows[0]!["zones"] ?? "")
                  .split(",")
                  .map((v) => v.trim())
                  .filter(Boolean),
                hours: { open: draft?.["open"] ?? "09:00", close: draft?.["close"] ?? "18:00" },
                finance: rows[0]!["finance"],
              }).then(load)
            }
          >
            Save settings (Super Admin)
          </Button>
        </section>
      )}
      {draft && kind === "tasks" && (
        <section className="framed-tool profile-form">
          <label className="field-label">
            Title
            <Input
              value={draft["title"] ?? ""}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              required
            />
          </label>
          <label className="field-label">
            Priority
            <Input
              value={draft["priority"] ?? "Normal"}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
            />
          </label>
          <Button
            onClick={() => void save(draft["_id"] ? `/tasks/${draft["_id"]}` : "/tasks", draft)}
          >
            Save
          </Button>
        </section>
      )}
      {draft && kind === "cohorts" && (
        <section className="framed-tool profile-form">
          {[
            "name",
            "employer",
            "propertyId",
            "quoteId",
            "checkIn",
            "checkOut",
            "members",
            "allowancePaise",
            "funding",
          ].map((f) => (
            <label className="field-label" key={f}>
              {f}
              <Input
                value={draft[f] ?? ""}
                onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
                required
              />
            </label>
          ))}
          <Button
            onClick={() =>
              void save("/cohorts", {
                ...draft,
                members: JSON.parse(draft["members"] || "[]"),
                allowancePaise: Number(draft["allowancePaise"]),
              })
            }
          >
            Save cohort
          </Button>
        </section>
      )}
      <div className="framed-tool">
        {rows.map((row, i) => (
          <article key={String(row["_id"] ?? i)} className="ops-row-actions">
            <strong>
              {String(row["title"] ?? row["name"] ?? row["enquiries"] ?? row["_id"] ?? i)}
            </strong>
            <small>{JSON.stringify(row)}</small>
            {kind === "tasks" && Boolean(row["_id"]) && (
              <>
                <Button
                  variant="outline"
                  onClick={() => void api(`/tasks/${row["_id"]}/complete`, "POST").then(load)}
                >
                  Complete
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void api(`/tasks/${row["_id"]}/archive`, "POST").then(load)}
                >
                  Archive
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    setDraft({
                      _id: String(row["_id"]),
                      title: String(row["title"] ?? ""),
                      priority: String(row["priority"] ?? "Normal"),
                      assigneeId: String(row["assigneeId"] ?? ""),
                    })
                  }
                >
                  Edit
                </Button>
              </>
            )}
            {kind === "cohorts" && Boolean(row["_id"]) && (
              <>
                <Button
                  variant="outline"
                  onClick={() => void api(`/cohorts/${row["_id"]}/approve`, "POST").then(load)}
                >
                  Approve
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void api(`/cohorts/${row["_id"]}/decline`, "POST").then(load)}
                >
                  Decline
                </Button>
              </>
            )}
          </article>
        ))}
      </div>
    </main>
  );
}
