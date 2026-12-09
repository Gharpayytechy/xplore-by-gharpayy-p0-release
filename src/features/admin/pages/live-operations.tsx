import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import { type Row, text, usePermissions } from "@/features/admin/live/commercial";
import {
  type Person,
  ownerLoader,
  fetchOwners,
  propertyLabel,
  staffLoader,
  useDebounced,
  useProperties,
  useStaffNames,
} from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  LivePage,
  Loading,
  Pager,
  PropertySelect,
  SearchBox,
  SearchSelect,
  Table,
  Toolbar,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

type Kind = "ownerships" | "units" | "enquiries";

const nextStages: Record<string, string[]> = {
  New: ["Qualified", "Lost"],
  Qualified: ["Quote", "Lost"],
  Quote: ["Follow-up", "Confirmed", "Lost"],
  "Follow-up": ["Quote", "Confirmed", "Lost"],
  Confirmed: ["Checked-in", "Lost"],
  "Checked-in": ["Checked-out", "Lost"],
};
const stages = [
  "New",
  "Qualified",
  "Quote",
  "Follow-up",
  "Confirmed",
  "Checked-in",
  "Checked-out",
  "Lost",
];

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const day = (value: unknown) => text(value).slice(0, 10);
/** Guest name and number: visible to Super Admin and Staff only (the API sends them to no one else). */
const guestName = (row: Row) =>
  text(row["alias"]) || text((row["contact"] as Record<string, unknown> | undefined)?.["name"]);
const guestPhone = (row: Row) =>
  text((row["contact"] as Record<string, unknown> | undefined)?.["phoneE164"]);

/** Loads one live collection and exposes a guarded mutate helper with page feedback. */
function useCollection(kind: Kind, query = "") {
  const [rows, setRows] = useState<Row[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    try {
      const endpoint = kind === "enquiries" ? "/staff/enquiries" : `/${kind}`;
      const result = await api<Record<string, unknown>>(`${endpoint}${query ? `?${query}` : ""}`);
      setRows((result[kind] as Row[] | undefined) ?? []);
      setHasMore(result["hasMore"] === true);
      setError("");
    } catch (e) {
      setError(message(e, "Unable to load live records."));
    } finally {
      setLoading(false);
    }
  }, [kind, query]);
  useEffect(() => {
    void load();
  }, [load]);
  /** Runs a write; returns an error message for the open dialog, or "" on success. */
  const mutate = async (
    path: string,
    method: "POST" | "PATCH",
    body: Record<string, unknown>,
    success: string,
  ) => {
    if (busy) return "Another change is in progress.";
    setBusy(true);
    try {
      await api(path, method, body);
      setNotice(success);
      setError("");
      await load();
      return "";
    } catch (e) {
      return message(e, "Unable to save the change.");
    } finally {
      setBusy(false);
    }
  };
  return { rows, hasMore, loading, busy, error, setError, notice, setNotice, load, mutate };
}

export function LiveOperationsPage({ kind }: { kind: Kind }) {
  if (kind === "units") return <UnitsPage />;
  if (kind === "ownerships") return <OwnershipsPage />;
  return <EnquiriesPage />;
}

// ---------------------------------------------------------------- Enquiries
interface EnquiryForm {
  id: string;
  alias: string;
  assigneeId: string;
  propertyId: string;
  reason: string;
}

function EnquiriesPage() {
  const can = usePermissions();
  const [stage, setStage] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search).trim();
  useEffect(() => setPage(1), [stage, term]);
  // Stage, search and page are applied on the server across every record the role may see.
  const params = new URLSearchParams({ page: String(page) });
  if (stage) params.set("stage", stage);
  if (term) params.set("search", term);
  const c = useCollection("enquiries", params.toString());
  const properties = useProperties(c.rows.map((r) => r["propertyId"]));
  const staff = useStaffNames(c.rows.map((r) => r["assigneeId"]));
  const [me, setMe] = useState<{ id: string; displayName: string } | null>(null);
  const [form, setForm] = useState<EnquiryForm | null>(null);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    void api<{ user: { id: string; displayName: string } }>("/auth/company/session")
      .then((s) => setMe(s.user))
      .catch(() => undefined);
  }, []);
  const assigneeName = (id: unknown) =>
    !id
      ? "Unassigned"
      : me && text(id) === me.id
        ? `${me.displayName} (me)`
        : (staff[text(id)] ?? "Assigned");
  const rows = c.rows;

  const save = async () => {
    if (!form) return;
    const err = await c.mutate(
      `/staff/enquiries/${form.id}`,
      "PATCH",
      {
        // Alias is required on the record, so a cleared field keeps the stored value.
        ...(form.alias.trim() && { alias: form.alias.trim() }),
        assigneeId: form.assigneeId || null,
        propertyId: form.propertyId || null,
        reason: form.reason,
      },
      "Enquiry updated.",
    );
    setFormError(err);
    if (!err) setForm(null);
  };

  return (
    <LivePage
      title="Enquiries"
      description="Live enquiry pipeline. Super Admin and Staff see and manage every enquiry."
      actions={
        <Button variant="outline" onClick={() => void c.load()}>
          <RefreshCw /> Refresh
        </Button>
      }
    >
      <Toolbar>
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search guest, phone, kind, channel, campaign, stage or ID"
        />
        <label>
          Stage
          <Choice value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">All stages</option>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Choice>
        </label>
      </Toolbar>
      <Feedback
        error={c.error}
        notice={c.notice}
        onDismiss={() => (c.setError(""), c.setNotice(""))}
      />
      {c.loading ? (
        <Loading label="Loading enquiries…" />
      ) : !rows.length ? (
        <EmptyState
          title={stage || term ? "No matching enquiries" : "No enquiries yet"}
          description={
            stage || term
              ? "Try another stage or search."
              : "Customer, corporate and tour enquiries appear here as they arrive."
          }
        />
      ) : (
        <Table headers={["Enquiry", "Stage", "Property", "Assignee", "Received", ""]}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td>
                <Cell
                  primary={guestName(row) || text(row["kind"]) || "Enquiry"}
                  secondary={[
                    guestName(row) && text(row["kind"]),
                    guestPhone(row),
                    text(row["channel"]),
                    text(row["campaign"]),
                    `#${row._id.slice(-6)}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                />
              </td>
              <td>
                <Badge>{text(row["stage"])}</Badge>
              </td>
              <td>{propertyLabel(properties, row["propertyId"]) || "—"}</td>
              <td>{assigneeName(row["assigneeId"])}</td>
              <td className="ops-nowrap">{day(row["createdAt"]) || "—"}</td>
              <Actions>
                {can("enquiries.manage") && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFormError("");
                        setForm({
                          id: row._id,
                          alias: text(row["alias"]),
                          assigneeId: text(row["assigneeId"]),
                          propertyId: text(row["propertyId"]),
                          reason: "",
                        });
                      }}
                    >
                      Edit
                    </Button>
                    {(nextStages[text(row["stage"])] ?? []).map((next) => (
                      <Button
                        key={next}
                        size="sm"
                        variant={next === "Lost" ? "ghost" : "outline"}
                        disabled={c.busy}
                        onClick={() =>
                          void c
                            .mutate(
                              `/staff/enquiries/${row._id}/transition`,
                              "POST",
                              { stage: next, reason: `Staff transition to ${next}` },
                              `Moved to ${next}.`,
                            )
                            .then((err) => err && c.setError(err))
                        }
                      >
                        {next === "Lost" ? "Mark lost" : `→ ${next}`}
                      </Button>
                    ))}
                  </>
                )}
              </Actions>
            </tr>
          ))}
        </Table>
      )}
      {!c.loading && <Pager page={page} hasMore={c.hasMore} onPage={setPage} />}
      <FormDialog
        open={form !== null}
        title="Edit enquiry"
        error={formError}
        busy={c.busy}
        submitLabel="Save enquiry"
        onClose={() => setForm(null)}
        onSubmit={() => void save()}
      >
        {form && (
          <FormGrid>
            <Field label="Guest alias" hint="Leave blank to keep the stored alias.">
              <Input
                value={form.alias}
                maxLength={120}
                onChange={(e) => setForm({ ...form, alias: e.target.value })}
              />
            </Field>
            <Field label="Assignee">
              <SearchSelect
                value={form.assigneeId}
                onChange={(assigneeId) => setForm({ ...form, assigneeId })}
                load={staffLoader}
                selectedLabel={form.assigneeId ? assigneeName(form.assigneeId) : ""}
                placeholder="Unassigned"
                clearLabel="Unassigned"
                searchPlaceholder="Search Super Admin or Staff by name"
                emptyText="No active staff match."
                label="Assignee"
              />
            </Field>
            <Field label="Property" wide>
              <PropertySelect
                properties={properties}
                value={form.propertyId}
                placeholder="No property"
                clearLabel="No property"
                onChange={(propertyId) => setForm({ ...form, propertyId })}
              />
            </Field>
            <Field label="Reason for change (optional)" wide>
              <Input
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </LivePage>
  );
}

// ---------------------------------------------------------------- Units
interface UnitForm {
  id?: string;
  propertyId: string;
  code: string;
  name: string;
  roomType: string;
  kind: "Room" | "Bed";
  capacity: string;
}

/** Room and bed inventory. Rendered at the top of the inventory route. */
function UnitsPage() {
  const can = usePermissions();
  const c = useCollection("units");
  const properties = useProperties(c.rows.map((r) => r["propertyId"]));
  const [propertyId, setPropertyId] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<UnitForm | null>(null);
  const [formError, setFormError] = useState("");
  const term = search.trim().toLowerCase();
  const rows = c.rows.filter(
    (r) =>
      (!propertyId || text(r["propertyId"]) === propertyId) &&
      (!term ||
        [r["name"], r["code"], r["roomType"]].some((v) => text(v).toLowerCase().includes(term))),
  );

  const save = async () => {
    if (!form) return;
    const capacity = Number(form.capacity);
    if (!form.propertyId) return setFormError("Select a property.");
    if (!Number.isInteger(capacity) || capacity < 1)
      return setFormError("Capacity must be a whole number of at least 1.");
    if (form.kind === "Bed" && capacity !== 1) return setFormError("A bed has a capacity of 1.");
    const body = {
      propertyId: form.propertyId,
      code: form.code.trim(),
      name: form.name.trim(),
      roomType: form.roomType.trim(),
      kind: form.kind,
      capacity,
    };
    const err = form.id
      ? await c.mutate(`/units/${form.id}`, "PATCH", body, "Unit updated.")
      : await c.mutate("/units", "POST", { ...body, sellable: true }, "Unit created.");
    setFormError(err);
    if (!err) setForm(null);
  };

  return (
    <LivePage
      title="Room and bed inventory"
      description="Sellable rooms and beds per property. Availability and pricing are managed below."
      actions={
        can("units.create") && (
          <Button
            onClick={() => {
              setFormError("");
              setForm({
                propertyId,
                code: "",
                name: "",
                roomType: "",
                kind: "Room",
                capacity: "1",
              });
            }}
          >
            <Plus /> Create unit
          </Button>
        )
      }
    >
      <Toolbar>
        <SearchBox value={search} onChange={setSearch} placeholder="Search name, code or type" />
        <label>
          Property
          <PropertySelect
            properties={properties}
            value={propertyId}
            placeholder="All properties"
            onChange={setPropertyId}
          />
        </label>
      </Toolbar>
      <Feedback
        error={c.error}
        notice={c.notice}
        onDismiss={() => (c.setError(""), c.setNotice(""))}
      />
      {c.loading ? (
        <Loading label="Loading units…" />
      ) : !rows.length ? (
        <EmptyState
          title={c.rows.length ? "No matching units" : "No rooms or beds yet"}
          description={
            c.rows.length
              ? "Try another property or search."
              : "Create rooms and beds to manage availability and pricing."
          }
        />
      ) : (
        <Table headers={["Unit", "Property", "Type", "Capacity", "Status", ""]}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td>
                <Cell primary={text(row["name"])} secondary={text(row["code"])} />
              </td>
              <td>{propertyLabel(properties, row["propertyId"]) || "—"}</td>
              <td>
                <Cell primary={text(row["roomType"])} secondary={text(row["kind"])} />
              </td>
              <td className="ops-num">{text(row["capacity"])}</td>
              <td>
                <Badge>{row["sellable"] === false ? "Not sellable" : "Active"}</Badge>
              </td>
              <Actions>
                {can("units.edit") && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFormError("");
                      setForm({
                        id: row._id,
                        propertyId: text(row["propertyId"]),
                        code: text(row["code"]),
                        name: text(row["name"]),
                        roomType: text(row["roomType"]),
                        kind: (text(row["kind"]) || "Room") as UnitForm["kind"],
                        capacity: text(row["capacity"]) || "1",
                      });
                    }}
                  >
                    Edit
                  </Button>
                )}
                {can("units.archive") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={c.busy}
                    onClick={() =>
                      void c
                        .mutate(`/units/${row._id}/archive`, "POST", {}, "Unit archived.")
                        .then((err) => err && c.setError(err))
                    }
                  >
                    Archive
                  </Button>
                )}
              </Actions>
            </tr>
          ))}
        </Table>
      )}
      <FormDialog
        open={form !== null}
        title={form?.id ? "Edit unit" : "Create unit"}
        error={formError}
        busy={c.busy}
        submitLabel={form?.id ? "Save unit" : "Create unit"}
        onClose={() => setForm(null)}
        onSubmit={() => void save()}
      >
        {form && (
          <FormGrid>
            <Field label="Property" wide>
              <PropertySelect
                properties={properties}
                value={form.propertyId}
                onChange={(id) => setForm({ ...form, propertyId: id })}
              />
            </Field>
            <Field label="Unit name">
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Code">
              <Input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
              />
            </Field>
            <Field label="Room type">
              <Input
                value={form.roomType}
                onChange={(e) => setForm({ ...form, roomType: e.target.value })}
              />
            </Field>
            <Field label="Kind">
              <Choice
                value={form.kind}
                onChange={(e) =>
                  setForm({
                    ...form,
                    kind: e.target.value as UnitForm["kind"],
                    capacity: e.target.value === "Bed" ? "1" : form.capacity,
                  })
                }
              >
                <option>Room</option>
                <option>Bed</option>
              </Choice>
            </Field>
            <Field
              label="Capacity"
              hint={form.kind === "Bed" ? "Beds always hold one guest." : undefined}
            >
              <Input
                type="number"
                min={1}
                max={50}
                disabled={form.kind === "Bed"}
                value={form.capacity}
                onChange={(e) => setForm({ ...form, capacity: e.target.value })}
              />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </LivePage>
  );
}

// ---------------------------------------------------------------- Ownerships
interface OwnershipForm {
  id?: string;
  propertyId: string;
  ownerUserId: string;
}
const checkKeys = ["agreement", "identity", "photos", "terms"] as const;

function OwnershipsPage() {
  const can = usePermissions();
  const c = useCollection("ownerships");
  const properties = useProperties(c.rows.map((r) => r["propertyId"]));
  const [form, setForm] = useState<OwnershipForm | null>(null);
  const [formError, setFormError] = useState("");
  const [linking, setLinking] = useState<{ id: string; ownerUserId: string } | null>(null);
  const [linkError, setLinkError] = useState("");
  const [checking, setChecking] = useState<{ id: string; checks: Record<string, boolean> } | null>(null);
  // Names of linked owner accounts, resolved by ID (owner-candidates accepts up to 25 IDs).
  const [owners, setOwners] = useState<Record<string, Person>>({});
  const linkedKey = [...new Set(c.rows.map((r) => text(r["ownerUserId"])).filter(Boolean))]
    .sort()
    .join(",");
  useEffect(() => {
    if (!linkedKey || !can("ownership.manage")) return;
    const ids = linkedKey.split(",");
    for (let i = 0; i < ids.length; i += 25)
      void fetchOwners({ ids: ids.slice(i, i + 25) })
        .then((r) =>
          setOwners((previous) => ({
            ...previous,
            ...Object.fromEntries(r.owners.map((o) => [o.id, o])),
          })),
        )
        .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedKey]);
  const ownerName = (id: unknown) =>
    text(id) ? (owners[text(id)]?.displayName ?? "Linked owner account") : "";
  const owner = (id: string) => owners[id];
  const link = async () => {
    if (!linking) return;
    if (!linking.ownerUserId) return setLinkError("Select an owner account.");
    const err = await c.mutate(
      `/ownerships/${linking.id}/link`,
      "POST",
      { ownerUserId: linking.ownerUserId },
      "Owner account linked.",
    );
    setLinkError(err);
    if (!err) setLinking(null);
  };
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const rows = c.rows.filter(
    (r) =>
      !term ||
      [r["onboardingAlias"], propertyLabel(properties, r["propertyId"]), ownerName(r["ownerUserId"])].some((v) =>
        text(v).toLowerCase().includes(term),
      ),
  );

  const save = async () => {
    if (!form) return;
    if (!form.id && !form.propertyId) return setFormError("Select a property.");
    const err = form.id
      ? await c.mutate(
          `/ownerships/${form.id}`,
          "PATCH",
          {},
          "Ownership updated.",
        )
      : await c.mutate(
          "/ownerships",
          "POST",
          {
            propertyId: form.propertyId,
            ownerUserId: form.ownerUserId,
          },
          "Onboarding started.",
        );
    setFormError(err);
    if (!err) setForm(null);
  };
  const action = (path: string, body: Record<string, unknown>, success: string) =>
    void c.mutate(path, "POST", body, success).then((err) => err && c.setError(err));

  return (
    <LivePage
      title="Property ownership"
      description="Owner onboarding, verification checks and portal access grants."
      actions={
        can("ownership.manage") && (
          <Button
            onClick={() => {
              setFormError("");
              setForm({ propertyId: "", ownerUserId: "" });
            }}
          >
            <Plus /> Start onboarding
          </Button>
        )
      }
    >
      <Toolbar>
        <SearchBox
          value={search}
          onChange={setSearch}
          placeholder="Search owner alias or property"
        />
      </Toolbar>
      <Feedback
        error={c.error}
        notice={c.notice}
        onDismiss={() => (c.setError(""), c.setNotice(""))}
      />
      {c.loading ? (
        <Loading label="Loading ownership records…" />
      ) : !rows.length ? (
        <EmptyState
          title={term ? "No matching owners" : "No owner onboarding yet"}
          description={
            term ? "Try another search." : "Start onboarding to link an owner to a property."
          }
        />
      ) : (
        <Table headers={["Owner", "Property", "Onboarding", "Checks", "Portal access", ""]}>
          {rows.map((row) => {
            const checks = (row["checks"] ?? {}) as Record<string, unknown>;
            const passed = checkKeys.filter((k) => checks[k] === true).length;
            const access = text(row["accessStatus"]) || "None";
            return (
              <tr key={row._id}>
                <td>
                  <Cell
                    primary={ownerName(row["ownerUserId"]) || text(row["onboardingAlias"]) || "Owner"}
                    secondary={
                      row["ownerUserId"]
                        ? `Account: ${ownerName(row["ownerUserId"])}`
                        : text(row["onboardingContact"]) || "No owner account linked"
                    }
                  />
                </td>
                <td>{propertyLabel(properties, row["propertyId"]) || "—"}</td>
                <td>
                  <Badge>{text(row["onboardingStatus"]) || "New"}</Badge>
                </td>
                <td className="ops-num">{passed} / 4</td>
                <td>
                  <Badge>{access === "None" ? "Not granted" : access}</Badge>
                </td>
                <Actions>
                  {can("ownership.manage") && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setFormError("");
                        setForm({
                          id: row._id,
                          propertyId: text(row["propertyId"]),
                          ownerUserId: text(row["ownerUserId"]),
                        });
                      }}
                    >
                      Edit
                    </Button>
                  )}
                  {can("ownership.manage") && access !== "Active" && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={c.busy}
                      onClick={() => {
                        setLinkError("");
                        setLinking({ id: row._id, ownerUserId: text(row["ownerUserId"]) });
                      }}
                    >
                      {row["ownerUserId"] ? "Change owner" : "Link owner"}
                    </Button>
                  )}
                  {can("ownership.manage") &&
                    access !== "Active" &&
                    Boolean(row["ownerUserId"]) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={c.busy}
                        onClick={() =>
                          action(`/ownerships/${row._id}/unlink`, {}, "Owner unlinked.")
                        }
                      >
                        Unlink
                      </Button>
                    )}
                  {can("ownership.review") && passed < 4 && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={c.busy}
                      onClick={() =>
                        setChecking({ id: row._id, checks: { ...(checks as Record<string, boolean>) } })
                      }
                    >
                      Verify checks
                    </Button>
                  )}
                  {can("ownership.grant") && access !== "Active" && (
                    <Button
                      size="sm"
                      disabled={c.busy || !row["ownerUserId"] || passed < 4}
                      title={
                        !row["ownerUserId"]
                          ? "Link an owner account first"
                          : passed < 4
                            ? "All four checks must pass first"
                            : undefined
                      }
                      onClick={() => action(`/ownerships/${row._id}/grant`, {}, "Access granted.")}
                    >
                      Grant
                    </Button>
                  )}
                  {can("ownership.revoke") && access === "Active" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={c.busy}
                      onClick={() => action(`/ownerships/${row._id}/revoke`, {}, "Access revoked.")}
                    >
                      Revoke
                    </Button>
                  )}
                </Actions>
              </tr>
            );
          })}
        </Table>
      )}
      <FormDialog
        open={form !== null}
        title={form?.id ? "Edit ownership" : "Assign property owner"}
        error={formError}
        busy={c.busy}
        submitLabel={form?.id ? "Save" : "Assign owner"}
        onClose={() => setForm(null)}
        onSubmit={() => void save()}
      >
        {form && (
          <FormGrid>
            <Field label="Property" wide>
              <PropertySelect
                properties={properties}
                value={form.propertyId}
                disabled={Boolean(form.id)}
                onChange={(id) => setForm({ ...form, propertyId: id })}
              />
            </Field>
            <Field label="Property Owner" wide>
              <SearchSelect value={form.ownerUserId} onChange={(id) => setForm({ ...form, ownerUserId: id })} load={ownerLoader} selectedLabel={ownerName(form.ownerUserId)} placeholder="Select active owner" searchPlaceholder="Search name, email or mobile" emptyText="No active owners match." label="Property Owner" />
              {form.ownerUserId && owners[form.ownerUserId] && <p className="field-hint">{owners[form.ownerUserId]?.displayName} · {owners[form.ownerUserId]?.email} · {owners[form.ownerUserId]?.mobile} · Active</p>}
            </Field>
          </FormGrid>
        )}
      </FormDialog>
      <FormDialog
        open={checking !== null}
        title="Verify ownership"
        description="Save each verification check independently. All four are required before portal access can be granted."
        error={c.error}
        busy={c.busy}
        submitLabel="Save checks"
        onClose={() => setChecking(null)}
        onSubmit={() => checking && void c.mutate(`/ownerships/${checking.id}/checks`, "POST", checking.checks, "Verification updated.").then((err) => { if (!err) setChecking(null); })}
      >
        {checking && <FormGrid>{checkKeys.map((key) => <label key={key}><input type="checkbox" checked={checking.checks[key] === true} onChange={(e) => setChecking({ ...checking, checks: { ...checking.checks, [key]: e.target.checked } })} /> {key === "agreement" ? "Agreement verified" : key === "identity" ? "Owner identity verified" : key === "photos" ? "Property photographs verified" : "Terms and conditions verified"}</label>)}</FormGrid>}
      </FormDialog>
      <FormDialog
        open={linking !== null}
        title="Link owner account"
        description="Choose an existing Property Owner account. Portal access still needs all checks and a separate grant."
        error={linkError}
        busy={c.busy}
        submitLabel="Link owner"
        disabled={!linking?.ownerUserId}
        onClose={() => setLinking(null)}
        onSubmit={() => void link()}
      >
        {linking && (
          <FormGrid>
            <Field
              label="Owner account"
              wide
              hint="Only active or pending Property Owner accounts are listed. Create one in User management first if needed."
            >
              <SearchSelect
                value={linking.ownerUserId}
                onChange={(ownerUserId) => setLinking({ ...linking, ownerUserId })}
                load={ownerLoader}
                selectedLabel={ownerName(linking.ownerUserId)}
                placeholder="Select owner account"
                searchPlaceholder="Search owner name or email"
                emptyText="No owner accounts match."
                label="Owner account"
              />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </LivePage>
  );
}
