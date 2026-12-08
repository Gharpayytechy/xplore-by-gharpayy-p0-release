import { useContext, useEffect, useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { api, fields, ApiError, managedRoles, PermissionsContext, type User } from "./api";

const actions = {
  reset: "Reset password",
  activate: "Activate",
  deactivate: "Deactivate",
  revoke: "Revoke sessions",
} as const;

export function StaffUsers() {
  const permissions = useContext(PermissionsContext);
  const [rows, setRows] = useState<User[]>([]);
  const [edit, setEdit] = useState<User>();
  const [notice, setNotice] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);

  function report(error: unknown) {
    setNotice(error instanceof ApiError ? error.message : "User management is unavailable.");
  }

  useEffect(() => {
    let current = true;
    void api<{ users: User[]; hasMore: boolean }>(`/staff/users?page=${page}&${query}`)
      .then(({ users, hasMore }) => {
        if (current) {
          setRows(users);
          setHasMore(hasMore);
        }
      })
      .catch((error: unknown) => {
        if (current) report(error);
      });
    return () => {
      current = false;
    };
  }, [page, query, revision]);

  async function write(path: string, method: string, payload?: object) {
    setNotice("");
    setTemporaryPassword("");
    setBusy(true);
    try {
      const response = await api<{ temporaryPassword?: string }>(path, method, payload);
      setTemporaryPassword(response.temporaryPassword ?? "");
      setEdit(undefined);
      setRevision((value) => value + 1);
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!permissions.includes(edit ? "accounts.edit" : "accounts.create")) return;
    void write(
      edit ? `/staff/users/${edit.id}` : "/staff/users",
      edit ? "PATCH" : "POST",
      fields(event),
    );
  }

  return (
    <main className="page-width account-page">
      <h1>User management</h1>
      <form
        className="framed-tool profile-form"
        onSubmit={(event) => {
          event.preventDefault();
          const params = new URLSearchParams();
          for (const [key, value] of Object.entries(fields(event)))
            if (value) params.set(key, value);
          setPage(1);
          setQuery(params.toString());
        }}
      >
        <label className="field-label">
          Search by name or email
          <Input name="search" maxLength={100} />
        </label>
        <label className="field-label">
          Role
          <select name="role">
            <option value="">All managed roles</option>
            {managedRoles.map((role) => (
              <option key={role}>{role}</option>
            ))}
          </select>
        </label>
        <label className="field-label">
          Status
          <select name="status">
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Inactive</option>
            <option>Pending</option>
          </select>
        </label>
        <Button type="submit">Filter</Button>
      </form>
      {notice && <p role="alert">{notice}</p>}
      {temporaryPassword && (
        <section className="framed-tool">
          <p>Temporary password. Copy it now and share it through a secure channel.</p>
          <output>{temporaryPassword}</output>{" "}
          <Button type="button" onClick={() => setTemporaryPassword("")}>
            Dismiss
          </Button>
        </section>
      )}
      <ul>
        {rows.map((user) => (
          <li key={user.id} className="framed-tool">
            <strong>{user.displayName}</strong>
            <p>
              {user.email} · {user.role} · {user.status}
            </p>
            <div className="hero-actions">
              {permissions.includes("accounts.edit") && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setEdit(user);
                    setTemporaryPassword("");
                  }}
                >
                  Edit
                </Button>
              )}
              {(["reset", user.status === "Active" ? "deactivate" : "activate", "revoke"] as const)
                .filter((action) => permissions.includes(`accounts.${action}`))
                .map((action) => (
                  <Button
                    variant="outline"
                    disabled={busy}
                    key={action}
                    onClick={() => {
                      if (window.confirm(`${action} account: ${user.displayName}?`))
                        void write(`/staff/users/${user.id}/${action}`, "POST");
                    }}
                  >
                    {actions[action]}
                  </Button>
                ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="hero-actions">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <Button variant="outline" disabled={!hasMore} onClick={() => setPage(page + 1)}>
          Next
        </Button>
      </div>
      {permissions.includes(edit ? "accounts.edit" : "accounts.create") && (
        <form key={edit?.id ?? "new"} className="framed-tool profile-form" onSubmit={submit}>
          <h2>{edit ? "Edit account" : "Create account"}</h2>
          <label className="field-label">
            Full name
            <Input name="displayName" defaultValue={edit?.displayName} maxLength={100} required />
          </label>
          <label className="field-label">
            Email
            <Input name="email" type="email" defaultValue={edit?.email} maxLength={254} required />
          </label>
          <label className="field-label">
            Mobile
            <Input name="mobile" type="tel" defaultValue={edit?.mobile} required />
          </label>
          <label className="field-label">
            Role
            <select name="role" defaultValue={edit?.role}>
              {managedRoles.map((role) => (
                <option key={role}>{role}</option>
              ))}
            </select>
          </label>
          <Button type="submit" disabled={busy}>
            {edit ? "Save changes" : "Create and issue temporary password"}
          </Button>
          {edit && (
            <Button type="button" variant="outline" onClick={() => setEdit(undefined)}>
              Cancel edit
            </Button>
          )}
        </form>
      )}
    </main>
  );
}
