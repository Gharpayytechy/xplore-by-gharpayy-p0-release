import { AdminLayout } from "@/features/admin/components/admin-layout";
import { AccountGate, Logout, PasswordForm } from "@/features/auth/account";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";

function CompanyLayout() {
  const path = useRouterState({ select: (state) => state.location.pathname.replace(/\/$/, "") });
  if (path === "/admin/login") return <Outlet />;
  return (
    <AccountGate portal="company">
      {({ user, permissions }) => {
        const canListAccounts = permissions.includes("accounts.list");
        if (path === "/admin/users" && !canListAccounts) return <p role="alert">Access denied.</p>;
        return (
          <>
            <div className="page-width hero-actions">
              <span>{user.displayName}</span>
              <Logout portal="company" />
              {canListAccounts && <Link to="/admin/users">User management</Link>}
            </div>
            {path === "/admin/users" ? (
              <>
                <Outlet />
                {permissions.includes("credentials.change") && (
                  <div className="page-width account-page">
                    <PasswordForm portal="company" required={false} />
                  </div>
                )}
              </>
            ) : (
              <AdminLayout />
            )}
          </>
        );
      }}
    </AccountGate>
  );
}
export const Route = createFileRoute("/admin")({ component: CompanyLayout });
