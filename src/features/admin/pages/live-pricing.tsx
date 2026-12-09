import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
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
import { unitLabel, useProperties, useUnits } from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  Check,
  Details,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  Loading,
  Section,
  Table,
  Toolbar,
  UnitSelect,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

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
  const units = useUnits();
  const properties = useProperties(units.map((u) => u["propertyId"]));
  const [formError, setFormError] = useState("");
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
  const unitName = (id: unknown) => unitLabel(units, properties, id) || "Unknown unit";

  const save = async () => {
    if (!form || busy) return;
    const built = ratePayload(form);
    if ("error" in built) return setFormError(built.error ?? "Invalid rate.");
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
      setFormError(
        e instanceof ApiError
          ? e.message
          : "Unable to create the rate. Overlapping same-kind rates must be replaced instead.",
      );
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
    setFormError("");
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

  const rateStatus = (row: Row) =>
    row["archived"] === true ? "Replaced" : row["approvedAt"] ? "Approved" : "Pending approval";
  const unitPicker = (value: string, onChange: (v: string) => void, placeholder?: string) => (
    <UnitSelect
      units={units}
      properties={properties}
      value={value}
      onChange={onChange}
      {...(placeholder && { placeholder })}
    />
  );
  const applied = (result?.["appliedRates"] as Record<string, unknown>[] | undefined) ?? [];

  return (
    <div className="ops-live">
      <Section
        title="Pricing"
        description="Date-effective rate rules. Approved rates are never edited; revise them with a replacement."
        actions={
          can("rate_rules.manage") && (
            <Button onClick={() => (setFormError(""), setForm(blankForm(unitId)), setNotice(""))}>
              <Plus /> Create rate
            </Button>
          )
        }
      >
        <Toolbar>
          <label>
            Room or bed
            {unitPicker(unitId, setUnitId, "All units")}
          </label>
          <Check label="Include replaced history" checked={showHistory} onChange={setShowHistory} />
        </Toolbar>
        <Feedback error={error} notice={notice} onDismiss={() => (setError(""), setNotice(""))} />
        {loading ? (
          <Loading label="Loading rates…" />
        ) : !rows.length ? (
          <EmptyState
            title="No rate rules"
            description={
              unitId
                ? "This unit has no rates in the selected view."
                : "Create a base rate for a unit, then approve it before quoting."
            }
          />
        ) : (
          <Table headers={["Rate", "Effective", "Nightly", "Packages", "Deposit", "Status", ""]}>
            {rows.map((row) => {
              const approved = Boolean(row["approvedAt"]);
              const archived = row["archived"] === true;
              const packages = (row["packages"] as Record<string, unknown>[] | undefined) ?? [];
              return (
                <tr key={row._id}>
                  <td>
                    <Cell primary={text(row["kind"])} secondary={unitName(row["unitId"])} />
                  </td>
                  <td className="ops-nowrap">
                    <Cell
                      primary={`${text(row["from"])} → ${text(row["to"])}`}
                      secondary={`Valid until ${text(row["validUntil"])}`}
                    />
                  </td>
                  <td className="ops-num">
                    {row["nightlyPaise"] !== undefined && row["nightlyPaise"] !== null
                      ? inr(row["nightlyPaise"])
                      : "—"}
                  </td>
                  <td>
                    {packages.length
                      ? packages
                          .map((p) => `${text(p["nights"])}n ${inr(p["amountPaise"])}`)
                          .join(", ")
                      : "—"}
                  </td>
                  <td className="ops-num">
                    <Cell
                      primary={inr(row["depositPaise"])}
                      secondary={`Max discount ${inr(row["maxDiscountPaise"])}`}
                    />
                  </td>
                  <td>
                    <Badge>{rateStatus(row)}</Badge>
                  </td>
                  <Actions>
                    {!approved && !archived && can("rate_rules.approve") && (
                      <Button size="sm" disabled={busy} onClick={() => void approve(row._id)}>
                        Approve
                      </Button>
                    )}
                    {approved && !archived && can("rate_rules.manage") && (
                      <Button size="sm" variant="outline" onClick={() => replace(row)}>
                        Revise
                      </Button>
                    )}
                  </Actions>
                </tr>
              );
            })}
          </Table>
        )}
      </Section>

      <Section
        title="Price calculator"
        description="Server calculation from approved rates: Seasonal, then Weekend/Weekday, then Base."
      >
        <div className="ops-calc">
          <FormGrid columns={4}>
            <Field label="Room or bed" wide>
              {unitPicker(calc.unitId, (v) => setCalc({ ...calc, unitId: v }))}
            </Field>
            <Field label="Check-in">
              <Input
                type="date"
                value={calc.day}
                onChange={(e) => setCalc({ ...calc, day: e.target.value })}
              />
            </Field>
            <Field label="Nights">
              <Input
                type="number"
                min={1}
                max={28}
                value={calc.nights}
                onChange={(e) => setCalc({ ...calc, nights: e.target.value })}
              />
            </Field>
            <Field label="Quantity">
              <Input
                type="number"
                min={1}
                value={calc.quantity}
                onChange={(e) => setCalc({ ...calc, quantity: e.target.value })}
              />
            </Field>
            <Field label="Basis">
              <Choice
                value={calc.basis}
                onChange={(e) => setCalc({ ...calc, basis: e.target.value })}
              >
                <option>Nightly</option>
                <option>Package</option>
              </Choice>
            </Field>
          </FormGrid>
          <div className="ops-editor-footer">
            <Button onClick={() => void calculate()}>Calculate</Button>
          </div>
        </div>
        {result && (
          <div aria-label="Calculation result">
            <Details
              items={[
                ["Rent", inr(result["rentPaise"])],
                ["Stay", `${text(result["checkIn"])} → ${text(result["checkOut"])}`],
                ["Nights", text(result["nights"])],
                ["Deposit", inr(result["depositPaise"])],
                ["Max discount", inr(result["maxDiscountPaise"])],
              ]}
            />
            {applied.length > 0 && (
              <Table headers={["Applied rate", "From", "To", "Amount"]}>
                {applied.map((r, i) => (
                  <tr key={i}>
                    <td>{text(r["kind"])}</td>
                    <td>{text(r["from"])}</td>
                    <td>{text(r["to"])}</td>
                    <td className="ops-num">
                      {inr(r["amountPaise"])}
                      {r["packageNights"]
                        ? ` (${text(r["packageNights"])}-night package)`
                        : " / night"}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </div>
        )}
      </Section>

      <FormDialog
        open={form !== null}
        wide
        title={form?.replacesRateRuleId ? "Replace approved rate" : "New rate"}
        description={
          form?.replacesRateRuleId
            ? `Replaces the ${form.kind} rate for ${unitName(form.unitId)}. Unit and kind are fixed; the original stays as history once the replacement is approved.`
            : "New rates need approval before they price quotations. Amounts are in paise."
        }
        error={formError}
        busy={busy}
        submitLabel="Save rate"
        onClose={() => setForm(null)}
        onSubmit={() => void save()}
      >
        {form && (
          <>
            <h3>Rate</h3>
            <FormGrid columns={3}>
              {!form.replacesRateRuleId && (
                <>
                  <Field label="Room or bed" wide>
                    {unitPicker(form.unitId, (v) => setForm({ ...form, unitId: v }))}
                  </Field>
                  <Field label="Kind">
                    <Choice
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
                    </Choice>
                  </Field>
                </>
              )}
              <Field label="Effective from">
                <Input
                  type="date"
                  value={form.from}
                  onChange={(e) => setForm({ ...form, from: e.target.value })}
                />
              </Field>
              <Field label="Effective to (exclusive)">
                <Input
                  type="date"
                  value={form.to}
                  onChange={(e) => setForm({ ...form, to: e.target.value })}
                />
              </Field>
              <Field label="Valid until (inclusive)">
                <Input
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                />
              </Field>
            </FormGrid>
            <h3>Amounts (paise)</h3>
            <FormGrid columns={3}>
              {amountFields.map(([key, label]) => (
                <Field label={label} key={key}>
                  <Input
                    inputMode="numeric"
                    value={form.amounts[key]}
                    onChange={(e) =>
                      setForm({ ...form, amounts: { ...form.amounts, [key]: e.target.value } })
                    }
                  />
                </Field>
              ))}
            </FormGrid>
            {form.kind === "Base" && (
              <>
                <h3>Packages</h3>
                <div className="ops-lines">
                  {form.packages.map((p, i) => (
                    <FormGrid columns={3} key={i}>
                      <Field label="Nights">
                        <Choice
                          value={String(p.nights)}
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
                        </Choice>
                      </Field>
                      <Field label="Package amount (paise)">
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
                      </Field>
                      <div className="ops-field-action">
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() =>
                            setForm({
                              ...form,
                              packages: form.packages.filter((_, j) => j !== i),
                            })
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    </FormGrid>
                  ))}
                  {!form.packages.length && (
                    <p className="ops-note">No packages. Nightly pricing applies.</p>
                  )}
                </div>
                {form.packages.length < packageNights.length && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      const next =
                        packageNights.find((n) => !form.packages.some((p) => p.nights === n)) ?? 5;
                      setForm({
                        ...form,
                        packages: [...form.packages, { nights: next, amountPaise: "" }],
                      });
                    }}
                  >
                    <Plus /> Add package
                  </Button>
                )}
                {packageError(form.packages, form.kind) && (
                  <p className="ops-feedback error mt-3">
                    {packageError(form.packages, form.kind)}
                  </p>
                )}
              </>
            )}
            <h3>Evidence</h3>
            <Field label="Source evidence" hint="Where this rate was agreed or published.">
              <Input
                value={form.source}
                onChange={(e) => setForm({ ...form, source: e.target.value })}
              />
            </Field>
          </>
        )}
      </FormDialog>
    </div>
  );
}
