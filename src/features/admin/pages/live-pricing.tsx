import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
type Rate = Record<string, unknown> & { _id: string };
export function LivePricingPage() {
  const [rows, setRows] = useState<Rate[]>([]);
  const [unitId, setUnitId] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const load = useCallback(async () => {
    try {
      const result = await api<Rate[]>(
        `/rate-rules${unitId ? `?unitId=${encodeURIComponent(unitId)}` : ""}`,
      );
      setRows(result);
      setError("");
      setStatus("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load rates.");
      setStatus("");
    }
  }, [unitId]);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Pricing</h1>
      <p>Database-backed rate rules and approvals.</p>
      <div className="hero-actions">
        <Input
          placeholder="Filter by unit ID"
          value={unitId}
          onChange={(e) => setUnitId(e.target.value)}
        />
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
        <p>No live rate rules found.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => (
            <article key={row._id} className="ops-row-actions">
              <div>
                <strong>{String(row["kind"] ?? "Rate rule")}</strong>
                <small>
                  {String(row["from"] ?? "")} – {String(row["to"] ?? "")} ·{" "}
                  {String(row["unitId"] ?? "")}
                </small>
              </div>
              {row["approvedAt"] ? (
                <span>Approved</span>
              ) : (
                <Button
                  variant="outline"
                  onClick={() =>
                    void api(`/rate-rules/${row._id}/approve`, "POST")
                      .then(load)
                      .catch((e) =>
                        setError(e instanceof ApiError ? e.message : "Unable to approve rate."),
                      )
                  }
                >
                  Approve
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
