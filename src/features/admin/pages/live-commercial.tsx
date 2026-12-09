import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/features/auth/api";
import { Input } from "@/components/ui/input";
export function LiveCommercialPage({ kind }: { kind: "quotes" | "bookings" | "invoices" }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const load = useCallback(async () => {
    try {
      const result = await api<Record<string, Record<string, unknown>[]>>(`/${kind}`);
      setRows(result[kind] ?? result["invoices"] ?? result["bookings"] ?? []);
      setError("");
      setStatus("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load live records.");
      setStatus("");
    }
  }, [kind]);
  useEffect(() => {
    void load();
  }, [load]);
  const action = async (path: string, body: Record<string, unknown> = {}) => {
    try {
      await api(path, "POST", body);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Action failed.");
    }
  };
  const create = async () => {
    if (!draft) return;
    try {
      await api(
        kind === "quotes" ? "/quotes" : "/bookings",
        "POST",
        kind === "quotes"
          ? {
              ...draft,
              quantity: Number(draft["quantity"]),
              expiresAt: new Date(draft["expiresAt"] ?? "").toISOString(),
              snapshot: JSON.parse(draft["snapshot"] || "{}"),
            }
          : { quoteId: draft["quoteId"] },
      );
      setDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to create record.");
    }
  };
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>{kind.charAt(0).toUpperCase() + kind.slice(1)}</h1>
      <p>Database-backed records with server-side authorization.</p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {status && <p>{status}</p>}
      {(kind === "quotes" || kind === "bookings") && (
        <Button
          onClick={() =>
            setDraft(
              kind === "quotes"
                ? {
                    enquiryId: "",
                    unitId: "",
                    checkIn: "",
                    checkOut: "",
                    quantity: "1",
                    expiresAt: "",
                    snapshot: "{}",
                  }
                : { quoteId: "" },
            )
          }
        >
          {" "}
          {kind === "quotes" ? "Create quotation" : "Confirm booking"}
        </Button>
      )}
      {draft && (
        <section className="framed-tool profile-form">
          {Object.keys(draft).map((field) => (
            <label className="field-label" key={field}>
              {field}
              <Input
                value={draft[field] ?? ""}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                required
              />
            </label>
          ))}
          <Button onClick={() => void create()}>Save</Button>
        </section>
      )}
      {!rows.length && !status ? (
        <p>No live records found.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row, i) => (
            <article key={String(row["_id"] ?? i)} className="ops-row-actions">
              <div>
                <strong>{String(row["number"] ?? row["quoteNumber"] ?? row["_id"] ?? i)}</strong>
                <small>{String(row["status"] ?? row["state"] ?? "")}</small>
              </div>
              {kind === "bookings" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/bookings/${row["_id"]}/check-in`)}
                  >
                    Check in
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/bookings/${row["_id"]}/check-out`)}
                  >
                    Check out
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/bookings/${row["_id"]}/cancel`)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void action(`/bookings/${row["_id"]}/extend`, { quoteId: row["quoteId"] })
                    }
                  >
                    Extend
                  </Button>
                </>
              )}
              {kind === "quotes" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/quotes/${row["_id"]}/approve`)}
                  >
                    Approve
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/quotes/${row["_id"]}/revise`)}
                  >
                    Revise
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/quotes/${row["_id"]}/share`)}
                  >
                    Share
                  </Button>
                </>
              )}
              {kind === "invoices" && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/invoices/${row["_id"]}/issue`)}
                  >
                    Issue
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void action(`/invoices/${row["_id"]}/void`, {
                        reason: "Operational correction",
                      })
                    }
                  >
                    Void
                  </Button>
                </>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
