import { useContext, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useDebounced } from "@/features/admin/live/lookups";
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
  SearchBox,
  Table,
  Toolbar,
} from "@/features/admin/live/ui";
import {
  api,
  ApiError,
  managedRoles,
  PermissionsContext,
  type ManagedRole,
  type User,
} from "./api";

const actions = {
  reset: "Reset password",
  activate: "Activate",
  deactivate: "Deactivate",
  revoke: "Revoke sessions",
} as const;
type Action = keyof typeof actions;
interface AccountForm {
  id?: string;
  displayName: string;
  email: string;
  mobile: string;
  role: ManagedRole;
}

export function StaffUsers() {
  const permissions = useContext(PermissionsContext);
  const [rows, setRows] = useState<User[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [form, setForm] = useState<AccountForm | null>(null);
  const [confirm, setConfirm] = useState<{ user: User; action: Action } | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const term = useDebounced(search.trim());
  const filtered = Boolean(term || role || status);

  const report = (e: unknown) =>
    e instanceof ApiError ? e.message : "User management is unavailable.";

  useEffect(() => {
    let current = true;
    const params = new URLSearchParams({ page: String(page) });
    if (term) params.set("search", term);
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    void api<{ users: User[]; hasMore: boolean }>(`/staff/users?${params.toString()}`)
      .then(({ users, hasMore }) => {
        if (current) {
          setRows(users);
          setHasMore(hasMore);
          setError("");
        }
      })
      .catch((e: unknown) => current && setError(report(e)))
      .finally(() => current && setLoaded(true));
    return () => {
      current = false;
    };
  }, [page, term, role, status, revision]);

  /** Runs an account write; returns an error message, or "" on success. */
  async function write(path: string, method: string, payload?: object, success = "Saved.") {
    setTemporaryPassword("");
    setBusy(true);
    try {
      const response = await api<{ temporaryPassword?: string }>(path, method, payload);
      setTemporaryPassword(response.temporaryPassword ?? "");
      setNotice(success);
      setRevision((value) => value + 1);
      return "";
    } catch (e) {
      return report(e);
    } finally {
      setBusy(false);
    }
  }

  const canCreate = permissions.includes("accounts.create");
  const openCreate = () => (
    setError(""),
    setForm({ displayName: "", email: "", mobile: "", role: "Operator" })
  );
  const save = async () => {
    if (!form) return;
    if (!permissions.includes(form.id ? "accounts.edit" : "accounts.create")) return;
    const { id, ...payload } = form;
    const err = await write(
      id ? `/staff/users/${id}` : "/staff/users",
      id ? "PATCH" : "POST",
      payload,
      id ? "Account updated." : "Account created. Share the temporary password securely.",
    );
    setError(err);
    if (!err) setForm(null);
  };

  return (
    <LivePage
      title="User management"
      description="Staff and property owner accounts. New accounts receive a one-time temporary password."
      actions={
        canCreate && (
          <Button onClick={openCreate}>
            <Plus /> Create account
          </Button>
        )
      }
    >
      <Toolbar>
        <SearchBox
          value={search}
          onChange={(v) => (setSearch(v), setPage(1))}
          placeholder="Search by name or email"
        />
        <label>
          Role
          <select value={role} onChange={(e) => (setRole(e.target.value), setPage(1))}>
            <option value="">All managed roles</option>
            {managedRoles.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))}>
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Inactive</option>
            <option>Pending</option>
          </select>
        </label>
      </Toolbar>
      <Feedback
        error={form || confirm ? "" : error}
        notice={notice}
        onDismiss={() => (setError(""), setNotice(""))}
      />
      {temporaryPassword && (
        <div className="ops-feedback" role="status">
          <div className="ops-secret">
            <span>Temporary password. Copy it now and share it through a secure channel:</span>
            <output>{temporaryPassword}</output>
          </div>
          <Button size="sm" variant="outline" onClick={() => setTemporaryPassword("")}>
            Dismiss
          </Button>
        </div>
      )}
      {!loaded ? (
        <Loading label="Loading accounts…" />
      ) : !rows.length ? (
        <EmptyState
          title={filtered ? "No matching accounts" : "No managed accounts yet"}
          description={
            filtered
              ? "Try a different search, role or status."
              : "Create accounts for operators, managers, reviewers and property owners."
          }
          action={
            !filtered &&
            canCreate && (
              <Button variant="outline" onClick={openCreate}>
                <Plus /> Create account
              </Button>
            )
          }
        />
      ) : (
        <>
          <Table headers={["Name", "Mobile", "Role", "Status", ""]}>
            {rows.map((user) => (
              <tr key={user.id}>
                <td>
                  <Cell primary={user.displayName} secondary={user.email} />
                </td>
                <td className="ops-nowrap">{user.mobile ?? "—"}</td>
                <td>{user.role}</td>
                <td>
                  <Badge>{user.status}</Badge>
                </td>
                <Actions>
                  {permissions.includes("accounts.edit") && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setError("");
                        setTemporaryPassword("");
                        setForm({
                          id: user.id,
                          displayName: user.displayName,
                          email: user.email,
                          mobile: user.mobile ?? "",
                          role: (managedRoles as string[]).includes(user.role)
                            ? (user.role as ManagedRole)
                            : "Operator",
                        });
                      }}
                    >
                      Edit
                    </Button>
                  )}
                  {(
                    [
                      "reset",
                      user.status === "Active" ? "deactivate" : "activate",
                      "revoke",
                    ] as const
                  )
                    .filter((action) => permissions.includes(`accounts.${action}`))
                    .map((action) => (
                      <Button
                        size="sm"
                        variant={action === "deactivate" ? "ghost" : "outline"}
                        disabled={busy}
                        key={action}
                        onClick={() => (setError(""), setConfirm({ user, action }))}
                      >
                        {actions[action]}
                      </Button>
                    ))}
                </Actions>
              </tr>
            ))}
          </Table>
          <div className="ops-pagination">
            <span>Page {page}</span>
            <Button
              size="sm"
              variant="outline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!hasMore}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}

      <FormDialog
        open={form !== null}
        title={form?.id ? "Edit account" : "Create account"}
        description={
          form?.id
            ? "Changes take effect on the account's next request."
            : "A temporary password is issued once; the user must change it at first sign-in."
        }
        error={error}
        busy={busy}
        submitLabel={form?.id ? "Save changes" : "Create and issue temporary password"}
        onClose={() => (setForm(null), setError(""))}
        onSubmit={() => void save()}
      >
        {form && (
          <FormGrid>
            <Field label="Full name">
              <Input
                value={form.displayName}
                maxLength={100}
                required
                onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              />
            </Field>
            <Field label="Email">
              <Input
                type="email"
                value={form.email}
                maxLength={254}
                required
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            <Field label="Mobile" hint="International format, or a 10-digit Indian number.">
              <Input
                type="tel"
                value={form.mobile}
                required
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              />
            </Field>
            <Field label="Role">
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as ManagedRole })}
              >
                {managedRoles.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </Field>
          </FormGrid>
        )}
      </FormDialog>

      <FormDialog
        open={confirm !== null}
        title={confirm ? `${actions[confirm.action]}?` : "Confirm"}
        description={confirm ? `${confirm.user.displayName} · ${confirm.user.email}` : undefined}
        error={error}
        busy={busy}
        submitLabel={confirm ? actions[confirm.action] : "Confirm"}
        onClose={() => (setConfirm(null), setError(""))}
        onSubmit={() => {
          if (!confirm) return;
          void write(
            `/staff/users/${confirm.user.id}/${confirm.action}`,
            "POST",
            undefined,
            `${actions[confirm.action]}: done.`,
          ).then((err) => {
            setError(err);
            if (!err) setConfirm(null);
          });
        }}
      >
        <p className="ops-note">
          {confirm?.action === "reset"
            ? "A new temporary password will be issued and existing sessions ended."
            : confirm?.action === "deactivate"
              ? "The account will be signed out and unable to sign in until reactivated."
              : confirm?.action === "revoke"
                ? "All active sessions for this account will be signed out."
                : "The account will be able to sign in again."}
        </p>
      </FormDialog>
    </LivePage>
  );
}
