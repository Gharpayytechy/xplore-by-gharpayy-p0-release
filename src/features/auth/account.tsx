import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { Choice } from "@/features/admin/live/choice";
import {
  ApiError,
  api,
  fields,
  ownEnquiries,
  PermissionsContext,
  safeReturnUrl,
  type Portal,
  companySignInRoles,
  portalForRole,
  type Session,
  type User,
  workspaceFor,
} from "./api";

function message(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "The account service is unavailable. Try again.";
}

export function AuthForm({ portal, register = false }: { portal: Portal; register?: boolean }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState("");
  // Bumped on every role switch: remounts the credential fields, which discards typed or
  // autofilled email and password and returns the password toggle to hidden.
  const [credentials, setCredentials] = useState(0);
  const title = register
    ? "Create your customer account"
    : portal === "company"
      ? "Company sign in"
      : "Sign in to Xplore";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = fields(event);
    // Company Sign In requires a role; Customer sign-in always claims Customer.
    const claimed = (portal === "company" ? role : "Customer") as User["role"];
    if (!register && !claimed) return setError("Select the role you are signing in as.");
    setBusy(true);
    setError("");
    try {
      if (register) {
        await api("/auth/register", "POST", values);
      } else {
        await api(`/auth/${portalForRole(claimed)}/login`, "POST", {
          email: values["email"],
          password: values["password"],
          role: claimed,
        });
      }
      const returnTo = safeReturnUrl(new URLSearchParams(window.location.search).get("returnTo"));
      if (register) {
        window.location.assign(`/login?returnTo=${encodeURIComponent(returnTo)}`);
      } else if (portal === "company") {
        // Staff may return to the console page they came from; owners go to their workspace.
        const workspace = workspaceFor(claimed);
        window.location.assign(
          workspace === "/admin" && returnTo.startsWith("/admin") && returnTo !== "/admin/login"
            ? returnTo
            : workspace,
        );
      } else {
        window.location.assign(returnTo);
      }
    } catch (error) {
      // A rejected sign-in never says which part was wrong (the server answers identically);
      // other failures such as rate limiting keep their own message.
      setError(
        !register && error instanceof ApiError && error.status === 401
          ? portal === "company"
            ? "Invalid email, password or selected role."
            : "Invalid email or password."
          : message(error),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={portal === "company" ? "ops-login" : "page-width account-page"}>
      {portal === "company" && (
        <div className="ops-brand" aria-hidden>
          <strong>xplore.</strong>
          <small>GHARPAYY OPERATIONS</small>
        </div>
      )}
      {portal === "company" && <p className="eyebrow">Xplore operations</p>}
      <h1>{title}</h1>
      {portal === "company" && (
        <p>Sign in with the company account issued by your administrator.</p>
      )}
      <form className="framed-tool profile-form" onSubmit={submit}>
        {register && (
          <>
            <label className="field-label">
              Full name
              <Input name="displayName" autoComplete="name" maxLength={100} required />
            </label>
            <label className="field-label">
              Mobile number
              <Input name="mobile" type="tel" autoComplete="tel" required />
            </label>
          </>
        )}
        {portal === "company" && (
          <label className="field-label">
            Sign in as
            <Choice
              value={role}
              // Only local state changes here: switching roles never sends a request.
              onChange={(e) => {
                if (e.target.value === role) return;
                setRole(e.target.value);
                setError("");
                setCredentials((n) => n + 1);
              }}
              disabled={busy}
              placeholder="Select your role"
              required
              aria-invalid={Boolean(error) && !role}
            >
              {companySignInRoles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Choice>
          </label>
        )}
        <Fragment key={credentials}>
          <label className="field-label">
            Email
            <Input name="email" type="email" autoComplete="username" maxLength={254} required />
          </label>
          <label className="field-label">
            Password
            <PasswordInput
              name="password"
              autoComplete={register ? "new-password" : "current-password"}
              minLength={register ? 12 : undefined}
              maxLength={128}
              required
            />
          </label>
        </Fragment>
        {register && (
          <label className="field-label">
            Confirm password
            <PasswordInput
              name="confirmPassword"
              autoComplete="new-password"
              minLength={12}
              maxLength={128}
              required
            />
          </label>
        )}
        {error && (
          <p role="alert" className="validation-error">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy}>
          {register ? "Create account" : "Sign in"}
        </Button>
        {portal === "external" &&
          (register ? (
            <a
              href={`/login?returnTo=${encodeURIComponent(safeReturnUrl(new URLSearchParams(window.location.search).get("returnTo")))}`}
            >
              Sign in
            </a>
          ) : (
            <Link to="/register">Create a customer account</Link>
          ))}
      </form>
    </main>
  );
}

export function PasswordForm({
  portal,
  required,
  username,
  heading = true,
}: {
  portal: Portal;
  required: boolean;
  /** The signed-in account's email, so password managers update the right saved login. */
  username: string;
  /** Hide the form's own heading when the page supplies one. */
  heading?: boolean | undefined;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = fields(event);
    setError("");
    setBusy(true);
    try {
      await api(`/auth/${portal}/password`, "POST", values);
      window.location.reload();
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="framed-tool profile-form" onSubmit={submit}>
      {heading && <h2>{required ? "Set your permanent password" : "Change password"}</h2>}
      <input
        className="password-username"
        type="email"
        autoComplete="username"
        value={username}
        readOnly
        tabIndex={-1}
        aria-hidden
      />
      {!required && (
        <label className="field-label">
          Current password
          <PasswordInput name="currentPassword" autoComplete="current-password" required />
        </label>
      )}
      <label className="field-label">
        New password
        <PasswordInput
          name="password"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </label>
      <label className="field-label">
        Confirm new password
        <PasswordInput
          name="confirmPassword"
          autoComplete="new-password"
          minLength={12}
          maxLength={128}
          required
        />
      </label>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy}>
        Save password
      </Button>
    </form>
  );
}

export function Logout({ portal, to }: { portal: Portal; to?: string | undefined }) {
  const [error, setError] = useState("");
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          void api(`/auth/${portal}/logout`, "POST")
            .then(() => {
              window.location.assign(to ?? (portal === "company" ? "/admin/login" : "/login"));
            })
            .catch((error: unknown) => setError(message(error)));
        }}
      >
        Sign out
      </Button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function AccountGate({
  portal,
  signIn,
  children,
}: {
  portal: Portal;
  /** Where to sign in again; defaults to the portal's own page. */
  signIn?: string | undefined;
  children: (session: Session) => ReactNode;
}) {
  const signInPath = signIn ?? (portal === "company" ? "/admin/login" : "/login");
  const [session, setSession] = useState<Session>();
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    void api<Session>(`/auth/${portal}/session`)
      .then((session) => {
        if (current) setSession(session);
      })
      .catch((error: unknown) => {
        if (current) setError(message(error));
      });
    return () => {
      current = false;
    };
  }, [portal]);

  if (error)
    return (
      <main className="page-width account-page">
        <p role="alert">{error}</p>
        <a href={signInPath}>Sign in</a>
      </main>
    );
  if (!session) return <p role="status">Checking session…</p>;
  if (session.mustChangePassword)
    return (
      <main className="page-width account-page">
        <PasswordForm key={portal} portal={portal} required username={session.user.email} />
        <Logout portal={portal} to={signInPath} />
      </main>
    );
  return (
    <PermissionsContext.Provider value={session.permissions}>
      {children(session)}
    </PermissionsContext.Provider>
  );
}

export function ExternalAccount() {
  return (
    <AccountGate portal="external">{({ user }) => <ExternalAccountView user={user} />}</AccountGate>
  );
}

function ExternalAccountView({ user }: { user: Session["user"] }) {
  useEffect(() => {
    if (user.role === "Property Owner") window.location.replace("/owner");
  }, [user.role]);
  const [properties, setProperties] = useState<
    Array<{ publicId: string; name: string; locality: string }>
  >([]);
  const [error, setError] = useState("");
  const [enquiries, setEnquiries] = useState<Array<{ _id: string; stage: string; alias: string }>>(
    [],
  );
  useEffect(() => {
    if (user.role !== "Property Owner") return;
    void api<{ properties: typeof properties }>("/owner/properties")
      .then((result) => setProperties(result.properties))
      .catch((e: unknown) => setError(message(e)));
  }, [user.role]);
  useEffect(() => {
    if (user.role === "Customer")
      void ownEnquiries()
        .then((result) => setEnquiries(result.enquiries))
        .catch((e: unknown) => setError(message(e)));
  }, [user.role]);
  return (
    <main className="page-width account-page">
      <h1>Your account</h1>
      <p>{user.displayName}</p>
      <p>{user.email}</p>
      {user.mobile && <p>{user.mobile}</p>}
      {user.role === "Property Owner" && (
        <section>
          <h2>Assigned properties</h2>
          {error && <p role="alert">{error}</p>}
          {!error && properties.length === 0 && <p>No active property assignments.</p>}
          {properties.map((property) => (
            <p key={property.publicId}>
              {property.name} · {property.locality}
            </p>
          ))}
        </section>
      )}
      {user.role === "Customer" && (
        <section>
          <h2>Your enquiries</h2>
          {!error && enquiries.length === 0 && <p>No submitted enquiries.</p>}
          {enquiries.map((enquiry) => (
            <p key={enquiry._id}>
              {enquiry.alias} · {enquiry.stage}
            </p>
          ))}
        </section>
      )}
      <Logout portal="external" />
    </main>
  );
}
