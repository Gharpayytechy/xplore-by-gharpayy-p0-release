import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { emptyFilters } from "@/features/admin/domain/reporting";
import { useAdmin } from "@/features/admin/state/admin-state";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  FileText,
  Inbox,
  KeyRound,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings2,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { canOpen } from "./nav-access";

export const adminLinks = [
  { path: "/admin", label: "Overview", icon: Activity, needs: null },
  { path: "/admin/properties", label: "Properties", icon: Building2, needs: "properties.view" },
  { path: "/admin/inventory", label: "Inventory", icon: CalendarDays, needs: "units.view" },
  { path: "/admin/enquiries", label: "Enquiries", icon: Inbox, needs: "enquiries.view" },
  { path: "/admin/quotes", label: "Quotes", icon: FileText, needs: "quotes.view" },
  { path: "/admin/invoices", label: "Invoices", icon: FileText, needs: "finance.view" },
  { path: "/admin/bookings", label: "Bookings", icon: KeyRound, needs: "bookings.view" },
  {
    path: "/admin/relocation",
    label: "Relocation",
    icon: BriefcaseBusiness,
    needs: "cohorts.view",
  },
  { path: "/admin/owners", label: "Owners", icon: Users, needs: "ownership.view" },
  { path: "/admin/tasks", label: "Tasks", icon: ListChecks, needs: "tasks.view" },
  { path: "/admin/reports", label: "Reports", icon: BarChart3, needs: "reports.view" },
  { path: "/admin/settings", label: "Settings", icon: Settings2, needs: "settings.view" },
] as const;

/**
 * Live operations shell. Every page under it reads and writes the server; there is no
 * browser-local training workspace, undo or reset behind the console.
 */
export function AdminLayout({
  account,
  children,
  permissions,
}: {
  /** The session's permissions; navigation shows only the pages they open. */
  permissions?: readonly string[];
  /** Signed-in account controls rendered in the console header. */
  account?: ReactNode;
  /** Page content; defaults to the routed outlet. */
  children?: ReactNode;
} = {}) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const nav = (mini = false) => (
    <nav aria-label="Operations navigation">
      {adminLinks
        .filter((item) => !permissions || canOpen(item.path, permissions))
        .map((item) => (
          <Button
            key={item.path}
            asChild
            variant="ghost"
            title={item.label}
            className={path === item.path ? "ops-nav-item active" : "ops-nav-item"}
          >
            <Link to={item.path} activeOptions={{ exact: true }} onClick={() => setDrawer(false)}>
              <item.icon />
              {!mini && <span>{item.label}</span>}
            </Link>
          </Button>
        ))}
    </nav>
  );
  return (
    <div className={`ops-app ${collapsed ? "ops-collapsed" : ""}`}>
      <aside className="ops-sidebar">
        <div className="ops-brand">
          <strong>{collapsed ? "x." : "xplore."}</strong>
          {!collapsed && <small>GHARPAYY OPERATIONS</small>}
        </div>
        {nav(collapsed)}
        {!collapsed && (
          <div className="ops-sidebar-note">
            <ShieldCheck />
            <span>
              Live records
              <br />
              Server-authorized actions
            </span>
          </div>
        )}
      </aside>
      <div className="ops-body">
        <header className="ops-header">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="ops-desktop"
              title={collapsed ? "Expand navigation" : "Collapse navigation"}
              aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="ops-mobile"
              aria-label="Open operations navigation"
              onClick={() => setDrawer(true)}
            >
              <Menu />
            </Button>
            <span>Operations console</span>
          </div>
          <div className="ops-header-actions">
            {account}
            <Button asChild variant="outline" className="ops-customer-link">
              <Link to="/">
                Customer site <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </header>
        <main className="ops-main">{children ?? <Outlet />}</main>
        <footer className="ops-footer">
          <span>Changes are recorded in the server audit trail</span>
        </footer>
      </div>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="ops-drawer">
          <SheetHeader>
            <SheetTitle>xplore operations</SheetTitle>
            <SheetDescription>Live operations console</SheetDescription>
          </SheetHeader>
          {nav()}
          {account && <div className="ops-drawer-account">{account}</div>}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Toolbar for the retained (unrouted) training pages that still read the local workspace. */
export function Toolbar() {
  const { w, filters: f, setFilters } = useAdmin();
  return (
    <div className="ops-toolbar">
      <label className="ops-search">
        <Search size={16} />
        <Input
          aria-label="Search local records"
          placeholder="Search local records"
          value={f.query}
          onChange={(e) => setFilters({ ...f, query: e.target.value })}
        />
      </label>
      <label>
        From
        <Input
          type="date"
          value={f.from}
          onChange={(e) => setFilters({ ...f, from: e.target.value })}
        />
      </label>
      <label>
        To
        <Input
          type="date"
          value={f.to}
          onChange={(e) => setFilters({ ...f, to: e.target.value })}
        />
      </label>
      <label>
        Zone
        <select value={f.zone} onChange={(e) => setFilters({ ...f, zone: e.target.value })}>
          <option value="">All zones</option>
          {w.settings.zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      <label>
        Property
        <select value={f.property} onChange={(e) => setFilters({ ...f, property: e.target.value })}>
          <option value="">All properties</option>
          {w.properties
            .filter((p) => !p.archived)
            .map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
        </select>
      </label>
      <Button
        variant="ghost"
        title="Clear filters"
        aria-label="Clear filters"
        size="icon"
        onClick={() => setFilters(emptyFilters)}
      >
        <X />
      </Button>
    </div>
  );
}
