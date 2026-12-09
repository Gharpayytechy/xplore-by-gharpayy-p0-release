import { Button } from "@/components/ui/button";
import { AdminLayout } from "@/features/admin/components/admin-layout";
import { AccountGate, Logout, PasswordForm } from "@/features/auth/account";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { UserRound } from "lucide-react";

function CompanyLayout() {
  const path = useRouterState({ select: (state) => state.location.pathname.replace(/\/$/, "") });
  if (path === "/admin/login") return <Outlet />;
  return (
    <AccountGate portal="company">
      {({ user, permissions }) => {
        const canListAccounts = permissions.includes("accounts.list");
        if (path === "/admin/users" && !canListAccounts) return <p role="alert">Access denied.</p>;
        return (
          <AdminLayout
            account={
              <div className="ops-account" aria-label="Signed-in account">
                <span className="ops-account-name" title={user.email}>
                  <UserRound aria-hidden />
                  {user.displayName}
                </span>
                {canListAccounts && (
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/admin/users">User management</Link>
                  </Button>
                )}
                <Logout portal="company" />
              </div>
            }
          >
            {path === "/admin/users" ? (
              <>
                <Outlet />
                {permissions.includes("credentials.change") && (
                  <div className="ops-live ops-password">
                    <PasswordForm portal="company" required={false} />
                  </div>
                )}
              </>
            ) : undefined}
          </AdminLayout>
        );
      }}
    </AccountGate>
  );
}
export const Route = createFileRoute("/admin")({ component: CompanyLayout });
