import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";

type Row = Record<string, unknown> & { _id: string };
export function LiveOperationsPage({ kind }: { kind: "ownerships" | "units" | "enquiries" }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [query, setQuery] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await api<Record<string, Row[]>>(
        `/${kind}${query && kind === "enquiries" ? `?search=${encodeURIComponent(query)}` : ""}`,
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
      </div>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {status && <p>{status}</p>}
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
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
