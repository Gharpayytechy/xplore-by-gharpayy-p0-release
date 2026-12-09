import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
type Rate = Record<string, unknown> & { _id: string };
export function LivePricingPage() {
  const [rows, setRows] = useState<Rate[]>([]);
  const [unitId, setUnitId] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [calculation, setCalculation] = useState("");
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
  const create = async () => {
    if (!draft) return;
    try {
      await api("/rate-rules", "POST", {
        ...draft,
        packages: [],
        nightlyPaise: Number(draft["nightlyPaise"] ?? 0),
        depositPaise: 0,
        maintenancePaise: 0,
        foodPaise: 0,
        feesPaise: 0,
        maxDiscountPaise: 0,
      });
      setDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to create rate.");
    }
  };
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
        <Button
          onClick={() =>
            setDraft({
              unitId: "",
              from: "",
              to: "",
              validUntil: "",
              kind: "Base",
              nightlyPaise: "",
              source: "",
            })
          }
        >
          Create rate
        </Button>
      </div>
      {draft && (
        <section className="framed-tool profile-form">
          {["unitId", "from", "to", "validUntil", "nightlyPaise", "source"].map((f) => (
            <label className="field-label" key={f}>
              {f}
              <Input
                value={draft[f] ?? ""}
                onChange={(e) => setDraft({ ...draft, [f]: e.target.value })}
                required
              />
            </label>
          ))}
          <select
            value={draft["kind"]}
            onChange={(e) => setDraft({ ...draft, kind: e.target.value })}
          >
            <option>Base</option>
            <option>Weekday</option>
            <option>Weekend</option>
            <option>Seasonal</option>
          </select>
          <Button onClick={() => void create()}>Save rate</Button>
        </section>
      )}
      <section className="framed-tool profile-form">
        <h2>Date-effective calculation</h2>
        <Input placeholder="Unit ID" id="calc-unit" />
        <Input type="date" id="calc-day" />
        <Input type="number" min="1" max="28" defaultValue="1" id="calc-nights" />
        <Button
          onClick={() => {
            const u = (document.getElementById("calc-unit") as HTMLInputElement).value;
            const d = (document.getElementById("calc-day") as HTMLInputElement).value;
            const n = (document.getElementById("calc-nights") as HTMLInputElement).value;
            void api<{ amountPaise: string }>(
              `/rate-rules/calculate?unitId=${u}&day=${d}&nights=${n}`,
            )
              .then((r) => setCalculation(`${r.amountPaise} paise`))
              .catch((e) => setError(e instanceof ApiError ? e.message : "Unable to calculate."));
          }}
        >
          Calculate
        </Button>
        {calculation && <p>{calculation}</p>}
      </section>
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
