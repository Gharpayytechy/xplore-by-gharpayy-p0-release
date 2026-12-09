// Property Owner workspace, reached through Company Sign In. Owners keep External-portal sessions
// with no staff permissions; the only data shown is what /owner/properties returns for grants
// that are Active. Other roles are sent to their own workspace.
import { useEffect, useState } from "react";
import { Building2, KeyRound } from "lucide-react";
import { ApiError, api, type Session, workspaceFor } from "./api";
import { AccountGate, Logout, PasswordForm } from "./account";

type OwnedProperty = {
  _id: string;
  publicId: string;
  name: string;
  locality: string;
  zone?: string;
};

export function OwnerWorkspace() {
  return (
    <AccountGate portal="external" signIn="/admin/login">
      {(session) => <OwnerView session={session} />}
    </AccountGate>
  );
}

function OwnerView({ session }: { session: Session }) {
  const { user } = session;
  const isOwner = user.role === "Property Owner";
  const [properties, setProperties] = useState<OwnedProperty[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!isOwner) return window.location.replace(workspaceFor(user.role));
    void api<{ properties: OwnedProperty[] }>("/owner/properties")
      .then((r) => setProperties(r.properties))
      .catch((e: unknown) => {
        setProperties([]);
        setError(e instanceof ApiError ? e.message : "Unable to load your properties.");
      });
  }, [isOwner, user.role]);
  if (!isOwner) return <p role="status">Opening your workspace…</p>;

  return (
    <div className="ops-owner">
      <header className="ops-owner-header">
        <div className="ops-brand" aria-hidden>
          <strong>xplore.</strong>
          <small>OWNER WORKSPACE</small>
        </div>
        <div className="ops-account" aria-label="Signed-in account">
          <span className="ops-account-name" title={user.email}>
            {user.displayName}
          </span>
          <Logout portal="external" to="/admin/login" />
        </div>
      </header>
      <main className="ops-live">
        <div className="ops-page-heading">
          <div>
            <p className="eyebrow">Property owner</p>
            <h1>Your properties</h1>
            <p>Properties with active portal access granted by the Xplore team.</p>
          </div>
        </div>
        {error && (
          <p role="alert" className="validation-error">
            {error}
          </p>
        )}
        {properties === null ? (
          <p role="status">Loading your properties…</p>
        ) : properties.length === 0 ? (
          <div className="ops-empty">
            <Building2 aria-hidden />
            <strong>No active property access yet</strong>
            <p>Access appears here once onboarding checks are complete and the team grants it.</p>
          </div>
        ) : (
          <ul className="ops-owner-list">
            {properties.map((p) => (
              <li key={p._id}>
                <Building2 aria-hidden />
                <div>
                  <strong>{p.name}</strong>
                  <small>{[p.locality, p.zone].filter(Boolean).join(" · ")}</small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
      {/* Voluntary changes need credentials.change, which the approved matrix does not give
          owners; first-login changes are handled by AccountGate. */}
      {session.permissions.includes("credentials.change") && (
        <section className="ops-live ops-password" aria-labelledby="owner-password">
          <div className="ops-password-intro">
            <h2 id="owner-password">
              <KeyRound aria-hidden /> Change your password
            </h2>
            <p>Use at least 12 characters. Changing it signs out your other sessions.</p>
          </div>
          <PasswordForm portal="external" required={false} heading={false} username={user.email} />
        </section>
      )}
    </div>
  );
}
