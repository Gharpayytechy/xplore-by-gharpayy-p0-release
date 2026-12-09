import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/features/auth/api";
import { Input } from "@/components/ui/input";
export function LiveCommercialPage({ kind }: { kind: "quotes" | "bookings" | "invoices" }) {
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Loading…");
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [enquiries, setEnquiries] = useState<Record<string, unknown>[]>([]);
  const [properties, setProperties] = useState<Record<string, unknown>[]>([]);
  const [units, setUnits] = useState<Record<string, unknown>[]>([]);
  const [selectorError, setSelectorError] = useState("");
  const [payments, setPayments] = useState<Record<string, unknown>[]>([]);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const load = useCallback(async () => {
    try {
      const result = await api<Record<string, Record<string, unknown>[]>>(`/${kind}`);
      setRows(result[kind] ?? result["invoices"] ?? result["bookings"] ?? []);
      if (kind === "invoices") setPayments(await api<Record<string, unknown>[]>("/payments"));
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
  useEffect(() => {
    if (kind !== "quotes") return;
    void Promise.all([
      api<{ enquiries: Record<string, unknown>[] }>("/staff/enquiries").then((r) =>
        setEnquiries(r.enquiries),
      ),
      api<{ properties: Record<string, unknown>[] }>("/properties?state=Published").then((r) =>
        setProperties(r.properties),
      ),
      api<{ units: Record<string, unknown>[] }>("/units").then((r) => setUnits(r.units)),
    ]).catch((e) =>
      setSelectorError(e instanceof ApiError ? e.message : "Unable to load quotation selectors."),
    );
  }, [kind]);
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
        kind === "quotes"
          ? "/quotes"
          : kind === "bookings"
            ? "/bookings"
            : draft["payment"] === "true"
              ? "/payments"
              : "/invoices",
        "POST",
        kind === "quotes"
          ? {
              ...draft,
              quantity: Number(draft["quantity"]),
              expiresAt: new Date(draft["expiresAt"] ?? "").toISOString(),
              snapshot: {
                alias: draft["snapshotAlias"] ?? "",
                propertyPublicId: draft["propertyPublicId"] ?? "",
                propertyName: draft["propertyName"] ?? "",
                zone: draft["zone"] ?? "",
                roomLabel: draft["roomLabel"] ?? "",
                guests: Number(draft["guests"] ?? 1),
                basis: draft["basis"] ?? "Nightly",
                appliedRates: [],
                lines: [],
                discountPaise: 0,
                depositPaise: 0,
                tokenPaise: 0,
                netPaise: Number(draft["netPaise"] ?? 0),
                taxPaise: 0,
                chargesPaise: 0,
                totalPaise: Number(draft["totalPaise"] ?? 0),
                balancePaise: Number(draft["balancePaise"] ?? 0),
                terms: draft["terms"] ?? "",
                customApproved: false,
              },
            }
          : kind === "bookings"
            ? { quoteId: draft["quoteId"] }
            : draft["payment"] === "true"
              ? {
                  ...draft,
                  chargePaise: Number(draft["chargePaise"] ?? 0),
                  depositPaise: Number(draft["depositPaise"] ?? 0),
                }
              : { ...draft, issuer: JSON.parse(draft["issuer"] || "{}") },
      );
      setDraft(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to create record.");
    }
  };
  const editQuote = async (id: string) => {
    try {
      const q = await api<Record<string, unknown>>(`/quotes/${id}`);
      const s = (q["snapshot"] ?? {}) as Record<string, unknown>;
      setDraft({
        _id: id,
        snapshotAlias: String(s["alias"] ?? ""),
        propertyPublicId: String(s["propertyPublicId"] ?? ""),
        propertyName: String(s["propertyName"] ?? ""),
        zone: String(s["zone"] ?? ""),
        roomLabel: String(s["roomLabel"] ?? ""),
        guests: String(s["guests"] ?? 1),
        basis: String(s["basis"] ?? "Nightly"),
        netPaise: String(s["netPaise"] ?? 0),
        totalPaise: String(s["totalPaise"] ?? 0),
        balancePaise: String(s["balancePaise"] ?? 0),
        terms: String(s["terms"] ?? ""),
      });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load quotation.");
    }
  };
  const showHistory = async (id: string) => {
    try {
      setHistory(await api<Record<string, unknown>[]>(`/quotes/${id}/history`));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load history.");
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
      {selectorError && kind === "quotes" && (
        <p role="alert" className="validation-error">
          {selectorError}
        </p>
      )}
      {status && <p>{status}</p>}
      {(kind === "quotes" || kind === "bookings" || kind === "invoices") && (
        <Button
          onClick={() =>
            setDraft(
              kind === "quotes"
                ? {
                    enquiryId: "",
                    unitId: "",
                    propertyId: "",
                    checkIn: "",
                    checkOut: "",
                    quantity: "1",
                    expiresAt: "",
                    snapshotAlias: "",
                    propertyPublicId: "",
                    propertyName: "",
                    zone: "",
                    roomLabel: "",
                    guests: "1",
                    basis: "Nightly",
                    netPaise: "0",
                    totalPaise: "0",
                    balancePaise: "0",
                    terms: "",
                  }
                : kind === "bookings"
                  ? { quoteId: "" }
                  : { quoteId: "", kind: "Invoice", documentDate: "", dueDate: "", issuer: "{}" },
            )
          }
        >
          {" "}
          {kind === "quotes"
            ? "Create quotation"
            : kind === "bookings"
              ? "Confirm booking"
              : "Create invoice"}
        </Button>
      )}
      {kind === "invoices" && (
        <Button
          onClick={() =>
            setDraft({
              payment: "true",
              invoiceId: "",
              kind: "Collection",
              chargePaise: "0",
              depositPaise: "0",
              method: "Bank record",
              reference: "",
              referenceKey: "",
              reason: "",
            })
          }
        >
          Record payment/refund/credit
        </Button>
      )}
      {draft && (
        <section className="framed-tool profile-form">
          {Object.keys(draft)
            .filter(
              (field) =>
                ![
                  "enquiryId",
                  "unitId",
                  "propertyPublicId",
                  "propertyName",
                  "zone",
                  "roomLabel",
                ].includes(field),
            )
            .map((field) => (
              <label className="field-label" key={field}>
                {field}
                <Input
                  value={draft[field] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                  required
                />
              </label>
            ))}
          {kind === "quotes" && (
            <>
              <label className="field-label">
                Enquiry
                <select
                  value={draft["enquiryId"] ?? ""}
                  onChange={(e) => setDraft({ ...draft, enquiryId: e.target.value })}
                >
                  <option value="">Select enquiry</option>
                  {enquiries.map((x) => (
                    <option key={String(x["_id"])} value={String(x["_id"])}>
                      {String(x["alias"] ?? x["_id"])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Property
                <select
                  value={draft["propertyId"] ?? ""}
                  onChange={(e) => {
                    const p = properties.find((x) => String(x["_id"]) === e.target.value);
                    setDraft({
                      ...draft,
                      propertyId: e.target.value,
                      propertyPublicId: String(p?.["publicId"] ?? ""),
                      propertyName: String(p?.["name"] ?? ""),
                      zone: String(p?.["zone"] ?? ""),
                      unitId: "",
                      roomLabel: "",
                    });
                  }}
                >
                  <option value="">Select property</option>
                  {properties.map((x) => (
                    <option key={String(x["_id"])} value={String(x["_id"])}>
                      {String(x["name"] ?? x["publicId"])}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Unit
                <select
                  value={draft["unitId"] ?? ""}
                  onChange={(e) => {
                    const u = units.find((x) => String(x["_id"]) === e.target.value);
                    setDraft({
                      ...draft,
                      unitId: e.target.value,
                      roomLabel: String(u?.["name"] ?? u?.["code"] ?? ""),
                    });
                  }}
                >
                  <option value="">Select unit</option>
                  {units
                    .filter(
                      (x) =>
                        !draft["propertyId"] || String(x["propertyId"]) === draft["propertyId"],
                    )
                    .map((x) => (
                      <option key={String(x["_id"])} value={String(x["_id"])}>
                        {String(x["name"] ?? x["code"])}
                      </option>
                    ))}
                </select>
              </label>
            </>
          )}
          <Button
            onClick={() =>
              void (draft["_id"]
                ? api(`/quotes/${draft["_id"]}`, "PATCH", {
                    snapshot: {
                      alias: draft["snapshotAlias"],
                      propertyPublicId: draft["propertyPublicId"],
                      propertyName: draft["propertyName"],
                      zone: draft["zone"],
                      roomLabel: draft["roomLabel"],
                      guests: Number(draft["guests"]),
                      basis: draft["basis"],
                      appliedRates: [],
                      lines: [],
                      discountPaise: 0,
                      depositPaise: 0,
                      tokenPaise: 0,
                      netPaise: Number(draft["netPaise"]),
                      taxPaise: 0,
                      chargesPaise: 0,
                      totalPaise: Number(draft["totalPaise"]),
                      balancePaise: Number(draft["balancePaise"]),
                      terms: draft["terms"],
                      customApproved: false,
                    },
                  }).then(() => {
                    setDraft(null);
                    return load();
                  })
                : create())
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
                  <Button variant="outline" onClick={() => void editQuote(String(row["_id"]))}>
                    Edit draft
                  </Button>
                  <Button variant="outline" onClick={() => void showHistory(String(row["_id"]))}>
                    History
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void action(`/quotes/${row["_id"]}/approve`)}
                  >
                    Approve
                  </Button>
                  <Button variant="outline" onClick={() => void editQuote(String(row["_id"]))}>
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
      {kind === "quotes" && history.length > 0 && (
        <section className="framed-tool">
          <h2>Quotation history</h2>
          {history.map((h, i) => (
            <p key={String(h["_id"] ?? i)}>
              Version {String(h["version"] ?? i + 1)} · {String(h["status"] ?? "")}
            </p>
          ))}
        </section>
      )}
      {kind === "invoices" && (
        <section className="framed-tool">
          <h2>Payment history</h2>
          {payments.map((p, i) => (
            <article key={String(p["_id"] ?? i)} className="ops-row-actions">
              <span>
                {String(p["kind"] ?? "")} · {String(p["chargePaise"] ?? "0")} paise
              </span>
              <small>{String(p["reference"] ?? "")}</small>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}
