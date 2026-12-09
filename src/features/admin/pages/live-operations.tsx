import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";

type Row = Record<string, unknown> & { _id: string };
const nextStages: Record<string, string[]> = {
  New: ["Qualified", "Lost"],
  Qualified: ["Quote", "Lost"],
  Quote: ["Follow-up", "Confirmed", "Lost"],
  "Follow-up": ["Quote", "Confirmed", "Lost"],
  Confirmed: ["Checked-in", "Lost"],
  "Checked-in": ["Checked-out", "Lost"],
};
export function LiveOperationsPage({ kind }: { kind: "ownerships" | "units" | "enquiries" }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [query, setQuery] = useState("");
  const load = useCallback(async () => {
    try {
      const endpoint = kind === "enquiries" ? "/staff/enquiries" : `/${kind}`;
      const result = await api<Record<string, Row[]>>(
        `${endpoint}${query && kind === "enquiries" ? `?search=${encodeURIComponent(query)}` : ""}`,
      );
      setRows(result[kind] ?? []);
      setError("");
      setStatus("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load live records.");
      setStatus("");
    }
  }, [kind, query]);
  useEffect(() => {
    void load();
  }, [load]);
  const label =
    kind === "ownerships"
      ? "Property ownership"
      : kind === "units"
        ? "Room and bed inventory"
        : "Enquiries";
  const mutate = async (
    path: string,
    method: "POST" | "PATCH",
    body: Record<string, unknown> = {},
  ) => {
    setError("");
    setStatus("Saving…");
    try {
      await api(path, method, body);
      setDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to save change.");
      setStatus("");
    }
  };
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>{label}</h1>
      <p>Database-backed records with server-side authorization.</p>
      <div className="hero-actions">
        <Input placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Button variant="outline" onClick={() => void load()}>
          Refresh
        </Button>
        {kind === "units" && (
          <Button
            onClick={() =>
              setDraft({
                propertyId: "",
                code: "",
                name: "",
                roomType: "",
                kind: "Room",
                capacity: "1",
              })
            }
          >
            Create unit
          </Button>
        )}
        {kind === "ownerships" && (
          <Button
            onClick={() => setDraft({ propertyId: "", onboardingAlias: "", onboardingContact: "" })}
          >
            Start onboarding
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {status && <p>{status}</p>}
      {draft && kind === "units" && (
        <section className="framed-tool profile-form">
          <h2>Create unit</h2>
          {["propertyId", "code", "name", "roomType"].map((field) => (
            <label className="field-label" key={field}>
              {field}
              <Input
                value={draft[field] ?? ""}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                required
              />
            </label>
          ))}
          <Button
            onClick={() =>
              void mutate("/units", "POST", {
                ...draft,
                capacity: Number(draft["capacity"]),
                kind: draft["kind"],
                sellable: true,
              })
            }
          >
            Save
          </Button>
        </section>
      )}
      {draft && kind === "ownerships" && (
        <section className="framed-tool profile-form">
          <h2>Ownership onboarding</h2>
          {["propertyId", "onboardingAlias", "onboardingContact"].map((field) => (
            <label className="field-label" key={field}>
              {field}
              <Input
                value={draft[field] ?? ""}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                required={field !== "onboardingContact"}
              />
            </label>
          ))}
          <Button
            onClick={() =>
              void mutate(
                draft["_id"] ? `/ownerships/${draft["_id"]}` : "/ownerships",
                draft["_id"] ? "PATCH" : "POST",
                draft,
              )
            }
          >
            Save
          </Button>
        </section>
      )}
      {draft && kind === "enquiries" && (
        <section className="framed-tool profile-form">
          <h2>Edit enquiry</h2>
          {["alias", "assigneeId", "propertyId", "reason"].map((field) => (
            <label className="field-label" key={field}>
              {field}
              <Input
                value={draft[field] ?? ""}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
              />
            </label>
          ))}
          <Button
            onClick={() =>
              void mutate(`/staff/enquiries/${draft["_id"]}`, "PATCH", {
                alias: draft["alias"],
                assigneeId: draft["assigneeId"] || null,
                propertyId: draft["propertyId"] || null,
                reason: draft["reason"],
              })
            }
          >
            Save
          </Button>
        </section>
      )}
      {!rows.length && !status ? (
        <p>No live records found.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => (
            <article key={row._id} className="ops-row-actions">
              <div>
                <strong>
                  {String(
                    row["onboardingAlias"] ?? row["alias"] ?? row["code"] ?? row["name"] ?? row._id,
                  )}
                </strong>
                <small>
                  {String(
                    row["onboardingStatus"] ?? row["stage"] ?? row["kind"] ?? row["state"] ?? "",
                  )}
                </small>
              </div>
              {kind === "units" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        _id: row._id,
                        propertyId: String(row["propertyId"] ?? ""),
                        code: String(row["code"] ?? ""),
                        name: String(row["name"] ?? ""),
                        roomType: String(row["roomType"] ?? ""),
                        kind: String(row["kind"] ?? "Room"),
                        capacity: String(row["capacity"] ?? "1"),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void mutate(`/units/${row._id}/archive`, "POST")}
                  >
                    Archive
                  </Button>
                </>
              )}
              {kind === "ownerships" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        _id: row._id,
                        onboardingAlias: String(row["onboardingAlias"] ?? ""),
                        onboardingContact: String(row["onboardingContact"] ?? ""),
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void mutate(`/ownerships/${row._id}/checks`, "POST", {
                        agreement: true,
                        identity: true,
                        photos: true,
                        terms: true,
                      })
                    }
                  >
                    Verify checks
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void mutate(`/ownerships/${row._id}/grant`, "POST")}
                  >
                    Grant
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void mutate(`/ownerships/${row._id}/revoke`, "POST")}
                  >
                    Revoke
                  </Button>
                </>
              )}
              {kind === "enquiries" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDraft({
                        _id: row._id,
                        alias: String(row["alias"] ?? ""),
                        assigneeId: String(row["assigneeId"] ?? ""),
                        propertyId: String(row["propertyId"] ?? ""),
                        reason: "",
                      })
                    }
                  >
                    Edit
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void mutate(`/staff/enquiries/${row._id}/transition`, "POST", {
                        stage: "Qualified",
                      })
                    }
                  >
                    Qualify
                  </Button>
                  {(nextStages[String(row["stage"])] ?? []).map((stage) => (
                    <Button
                      key={stage}
                      variant="outline"
                      onClick={() =>
                        void mutate(`/staff/enquiries/${row._id}/transition`, "POST", {
                          stage,
                          reason: `Staff transition to ${stage}`,
                        })
                      }
                    >
                      {stage}
                    </Button>
                  ))}
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
