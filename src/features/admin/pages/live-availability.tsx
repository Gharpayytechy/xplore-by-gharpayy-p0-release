import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
export function LiveAvailabilityPage() {
  const [unitId, setUnitId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [state, setState] = useState("Confirmed");
  const [capacity, setCapacity] = useState("0");
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [message, setMessage] = useState("");
  const load = async () => {
    try {
      setRows(
        await api<Record<string, unknown>[]>(
          `/availability?unitId=${encodeURIComponent(unitId)}&from=${from}&to=${to}`,
        ),
      );
      setMessage("");
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : "Unable to load availability.");
    }
  };
  const save = async () => {
    try {
      await api("/availability/range", "POST", {
        unitId,
        from,
        to,
        state,
        capacity: Number(capacity),
      });
      await load();
      setMessage("Availability updated.");
    } catch (e) {
      setMessage(e instanceof ApiError ? e.message : "Unable to update availability.");
    }
  };
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Availability</h1>
      <p>Date-wise capacity and blackout controls.</p>
      <div className="framed-tool profile-form">
        <label className="field-label">
          Unit ID
          <Input value={unitId} onChange={(e) => setUnitId(e.target.value)} required />
        </label>
        <label className="field-label">
          From
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required />
        </label>
        <label className="field-label">
          To
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} required />
        </label>
        <label className="field-label">
          State
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option>Confirmed</option>
            <option>Unknown</option>
            <option>Blocked</option>
          </select>
        </label>
        <label className="field-label">
          Capacity
          <Input
            type="number"
            min="0"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
          />
        </label>
        <div className="hero-actions">
          <Button onClick={() => void load()}>Load</Button>
          <Button onClick={() => void save()}>Update range</Button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="framed-tool">
        {rows.map((row) => (
          <article key={String(row["_id"])} className="ops-row-actions">
            <strong>{String(row["day"] ?? "")}</strong>
            <span>
              {String(row["state"] ?? "")} · capacity {String(row["capacity"] ?? "")} · reserved{" "}
              {String(row["reservedCount"] ?? "0")}
            </span>
          </article>
        ))}
      </div>
    </main>
  );
}
