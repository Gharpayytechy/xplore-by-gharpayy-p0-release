import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import {
  type AmountField,
  type Kind,
  type RateForm,
  amountFields,
  ratePayload,
} from "@/features/admin/live/forms";
import {
  type PackageEntry,
  type Row,
  addDays,
  businessToday,
  inr,
  packageError,
  packageNights,
  parsePaise,
  text,
  usePermissions,
  validDay,
} from "@/features/admin/live/commercial";

const blankForm = (unitId = ""): RateForm => ({
  unitId,
  kind: "Base",
  from: businessToday(),
  to: addDays(businessToday(), 90),
  validUntil: addDays(businessToday(), 90),
  source: "",
  amounts: {
    nightlyPaise: "",
    depositPaise: "0",
    maintenancePaise: "0",
    foodPaise: "0",
    feesPaise: "0",
    maxDiscountPaise: "0",
  },
  packages: [],
  replacesRateRuleId: "",
});

export function LivePricingPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Row[]>([]);
  const [units, setUnits] = useState<Row[]>([]);
  const [unitId, setUnitId] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<RateForm | null>(null);
  const [calc, setCalc] = useState({
    unitId: "",
    day: businessToday(),
    nights: "7",
    quantity: "1",
    basis: "Nightly",
  });
  const [result, setResult] = useState<Record<string, unknown> | null>(null);
  const fail = (e: unknown, fallback: string) =>
    setError(e instanceof ApiError ? e.message : fallback);

  const load = useCallback(async () => {
    try {
      const query = new URLSearchParams({
        ...(unitId && { unitId }),
        ...(showHistory && { includeArchived: "true" }),
      }).toString();
      setRows(await api<Row[]>(`/rate-rules${query ? `?${query}` : ""}`));
      setError("");
    } catch (e) {
      fail(e, "Unable to load rates.");
    } finally {
      setLoading(false);
    }
  }, [unitId, showHistory]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void api<{ units: Row[] }>("/units")
      .then((r) => setUnits(r.units))
      .catch(() => setUnits([]));
  }, []);
  const unitName = (id: unknown) => {
    const u = units.find((x) => x._id === text(id));
    return u ? `${text(u["name"])} (${text(u["code"])})` : text(id);
  };

  const save = async () => {
    if (!form || busy) return;
    const built = ratePayload(form);
    if ("error" in built) return setError(built.error ?? "Invalid rate.");
    setBusy(true);
    try {
      await api("/rate-rules", "POST", built.payload);
      setForm(null);
      setNotice(
        form.replacesRateRuleId
          ? "Replacement created; approve it to retire the previous rate."
          : "Rate created; approval required before use.",
      );
      await load();
    } catch (e) {
      fail(e, "Unable to create the rate. Overlapping same-kind rates must be replaced instead.");
    } finally {
      setBusy(false);
    }
  };
  const approve = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await api(`/rate-rules/${id}/approve`, "POST", {});
      setNotice("Rate approved.");
      await load();
    } catch (e) {
      fail(e, "Unable to approve rate.");
    } finally {
      setBusy(false);
    }
  };
  /** Starts a replacement prefilled from an approved rate; the original stays as history. */
  const replace = (r: Row) => {
    const packages = ((r["packages"] as Record<string, unknown>[] | undefined) ?? []).map((p) => ({
      nights: Number(p["nights"]),
      amountPaise: text(p["amountPaise"]),
    }));
    setForm({
      unitId: text(r["unitId"]),
      kind: text(r["kind"]) as Kind,
      from: text(r["from"]),
      to: text(r["to"]),
      validUntil: text(r["validUntil"]),
      source: "",
      amounts: Object.fromEntries(amountFields.map(([k]) => [k, text(r[k])])) as Record<
        AmountField,
        string
      >,
      packages,
      replacesRateRuleId: r._id,
    });
    setNotice("");
  };
  const calculate = async () => {
    if (!calc.unitId || !validDay(calc.day))
      return setError("Select a unit and a valid check-in date.");
    try {
      setResult(
        await api<Record<string, unknown>>(
          `/rate-rules/calculate?unitId=${calc.unitId}&day=${calc.day}&nights=${calc.nights}&quantity=${calc.quantity}&basis=${calc.basis}`,
        ),
      );
      setError("");
    } catch (e) {
      setResult(null);
      fail(e, "No approved pricing covers this stay.");
    }
  };

  const unitSelect = (
    value: string,
    onChange: (v: string) => void,
    label: string,
    allowAll = false,
  ) => (
    <label className="field-label">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allowAll ? "All units" : "Select unit"}</option>
        {units
          .filter((u) => u["archived"] !== true)
          .map((u) => (
            <option key={u._id} value={u._id}>
              {text(u["name"])} · {text(u["kind"])} ({text(u["code"])})
            </option>
          ))}
      </select>
    </label>
  );

  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Pricing</h1>
      <p>
        Date-effective rate rules. Approved rates are never edited; revise them with a replacement.
      </p>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="hero-actions">
        {unitSelect(unitId, setUnitId, "Unit filter", true)}
        <label className="field-label">
          <input
            type="checkbox"
            checked={showHistory}
            onChange={(e) => setShowHistory(e.target.checked)}
          />{" "}
          Include replaced history
        </label>
        {can("rate_rules.manage") && (
          <Button onClick={() => (setForm(blankForm(unitId)), setNotice(""))}>Create rate</Button>
        )}
      </div>

      {form && (
        <section className="framed-tool profile-form" aria-label="Rate rule">
          <h2>{form.replacesRateRuleId ? "Replace approved rate" : "New rate"}</h2>
          {form.replacesRateRuleId ? (
            <p>
              Replaces {form.kind} rate {form.replacesRateRuleId} for {unitName(form.unitId)}. Unit
              and kind are fixed.
            </p>
          ) : (
            <>
              {unitSelect(form.unitId, (v) => setForm({ ...form, unitId: v }), "Unit")}
              <label className="field-label">
                Kind
                <select
                  value={form.kind}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      kind: e.target.value as Kind,
                      packages: e.target.value === "Base" ? form.packages : [],
                    })
                  }
                >
                  <option>Base</option>
                  <option>Weekday</option>
                  <option>Weekend</option>
                  <option>Seasonal</option>
                </select>
              </label>
            </>
          )}
          <div className="hero-actions">
            <label className="field-label">
              Effective from
              <Input
                type="date"
                value={form.from}
                onChange={(e) => setForm({ ...form, from: e.target.value })}
              />
            </label>
            <label className="field-label">
              Effective to (exclusive)
              <Input
                type="date"
                value={form.to}
                onChange={(e) => setForm({ ...form, to: e.target.value })}
              />
            </label>
            <label className="field-label">
              Valid until (inclusive)
              <Input
                type="date"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
              />
            </label>
          </div>
          <div className="hero-actions">
            {amountFields.map(([key, label]) => (
              <label className="field-label" key={key}>
                {label}
                <Input
                  inputMode="numeric"
                  value={form.amounts[key]}
                  onChange={(e) =>
                    setForm({ ...form, amounts: { ...form.amounts, [key]: e.target.value } })
                  }
                />
              </label>
            ))}
          </div>
          {form.kind === "Base" && (
            <fieldset aria-label="Packages">
              <legend>Packages</legend>
              {form.packages.map((p, i) => (
                <div className="hero-actions" key={i}>
                  <label className="field-label">
                    Nights
                    <select
                      value={p.nights}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          packages: form.packages.map((x, j) =>
                            j === i ? { ...x, nights: Number(e.target.value) } : x,
                          ),
                        })
                      }
                    >
                      {packageNights.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    Package amount (paise)
                    <Input
                      inputMode="numeric"
                      value={p.amountPaise}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          packages: form.packages.map((x, j) =>
                            j === i ? { ...x, amountPaise: e.target.value } : x,
                          ),
                        })
                      }
                    />
                  </label>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setForm({ ...form, packages: form.packages.filter((_, j) => j !== i) })
                    }
                  >
                    Remove
                  </Button>
                </div>
              ))}
              {form.packages.length < packageNights.length && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const next =
                      packageNights.find((n) => !form.packages.some((p) => p.nights === n)) ?? 5;
                    setForm({
                      ...form,
                      packages: [...form.packages, { nights: next, amountPaise: "" }],
                    });
                  }}
                >
                  Add package
                </Button>
              )}
              {packageError(form.packages, form.kind) && (
                <p className="validation-error">{packageError(form.packages, form.kind)}</p>
              )}
            </fieldset>
          )}
          <label className="field-label">
            Source evidence
            <Input
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
            />
          </label>
          <div className="hero-actions">
            <Button disabled={busy} onClick={() => void save()}>
              Save rate
            </Button>
            <Button variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}

      <section className="framed-tool profile-form" aria-label="Date-effective calculation">
        <h2>Date-effective calculation</h2>
        <div className="hero-actions">
          {unitSelect(calc.unitId, (v) => setCalc({ ...calc, unitId: v }), "Unit")}
          <label className="field-label">
            Check-in
            <Input
              type="date"
              value={calc.day}
              onChange={(e) => setCalc({ ...calc, day: e.target.value })}
            />
          </label>
          <label className="field-label">
            Nights
            <Input
              type="number"
              min={1}
              max={28}
              value={calc.nights}
              onChange={(e) => setCalc({ ...calc, nights: e.target.value })}
            />
          </label>
          <label className="field-label">
            Quantity
            <Input
              type="number"
              min={1}
              value={calc.quantity}
              onChange={(e) => setCalc({ ...calc, quantity: e.target.value })}
            />
          </label>
          <label className="field-label">
            Basis
            <select
              value={calc.basis}
              onChange={(e) => setCalc({ ...calc, basis: e.target.value })}
            >
              <option>Nightly</option>
              <option>Package</option>
            </select>
          </label>
          <Button onClick={() => void calculate()}>Calculate</Button>
        </div>
        {result && (
          <div aria-label="Calculation result">
            <p>
              Rent {inr(result["rentPaise"])} for {text(result["nights"])} nights ·{" "}
              {text(result["checkIn"])} → {text(result["checkOut"])} · deposit{" "}
              {inr(result["depositPaise"])} · max discount {inr(result["maxDiscountPaise"])}
            </p>
            {((result["appliedRates"] as Record<string, unknown>[] | undefined) ?? []).map(
              (r, i) => (
                <p key={i}>
                  {text(r["kind"])} · {text(r["from"])} → {text(r["to"])} · {inr(r["amountPaise"])}
                  {r["packageNights"]
                    ? ` (${text(r["packageNights"])}-night package)`
                    : " per night"}
                </p>
              ),
            )}
          </div>
        )}
      </section>

      {loading ? (
        <p role="status">Loading…</p>
      ) : !rows.length ? (
        <p>No live rate rules found.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => {
            const approved = Boolean(row["approvedAt"]);
            const archived = row["archived"] === true;
            const packages = (row["packages"] as Record<string, unknown>[] | undefined) ?? [];
            return (
              <article key={row._id} className="ops-row-actions">
                <div>
                  <strong>
                    {text(row["kind"])} · {unitName(row["unitId"])}
                  </strong>
                  <small>
                    {text(row["from"])} → {text(row["to"])} · valid until {text(row["validUntil"])}{" "}
                    ·{" "}
                    {row["nightlyPaise"] !== undefined && row["nightlyPaise"] !== null
                      ? `${inr(row["nightlyPaise"])}/night`
                      : "packages only"}
                    {packages.length
                      ? ` · packages ${packages.map((p) => `${text(p["nights"])}n ${inr(p["amountPaise"])}`).join(", ")}`
                      : ""}{" "}
                    · deposit {inr(row["depositPaise"])} · max discount{" "}
                    {inr(row["maxDiscountPaise"])} · {text(row["source"])}
                    {row["replacesRateRuleId"]
                      ? ` · replaces ${text(row["replacesRateRuleId"])}`
                      : ""}{" "}
                    · {archived ? "Replaced (history)" : approved ? "Approved" : "Pending approval"}
                  </small>
                </div>
                {!approved && !archived && can("rate_rules.manage") && (
                  <Button variant="outline" disabled={busy} onClick={() => void approve(row._id)}>
                    Approve
                  </Button>
                )}
                {approved && !archived && can("rate_rules.manage") && (
                  <Button variant="outline" onClick={() => replace(row)}>
                    Revise
                  </Button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
