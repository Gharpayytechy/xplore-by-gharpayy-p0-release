import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Confirm } from "@/features/admin/components/admin-ui";
import { emptyFilters } from "@/features/admin/domain/reporting";
import { AdminProvider, useAdmin } from "@/features/admin/state/admin-state";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  FileText,
  FlaskConical,
  Inbox,
  KeyRound,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Search,
  Settings2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";

export const adminLinks = [
  { path: "/admin", label: "Overview", icon: Activity },
  { path: "/admin/properties", label: "Properties", icon: Building2 },
  { path: "/admin/inventory", label: "Inventory", icon: CalendarDays },
  { path: "/admin/enquiries", label: "Enquiries", icon: Inbox },
  { path: "/admin/quotes", label: "Quotes", icon: FileText },
  { path: "/admin/invoices", label: "Invoices", icon: FileText },
  { path: "/admin/bookings", label: "Bookings", icon: KeyRound },
  { path: "/admin/relocation", label: "Relocation", icon: BriefcaseBusiness },
  { path: "/admin/owners", label: "Owners", icon: Users },
  { path: "/admin/tasks", label: "Tasks", icon: ListChecks },
  { path: "/admin/reports", label: "Reports", icon: BarChart3 },
  { path: "/admin/settings", label: "Settings", icon: Settings2 },
] as const;

export function AdminLayout() {
  return (
    <AdminProvider>
      <AdminShell />
    </AdminProvider>
  );
}

function AdminShell() {
  const { w, ready, error, notice, dispatch, undo, canUndo, reset, dismiss } = useAdmin();
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const nav = (mini = false) => (
    <nav aria-label="Operations navigation">
      {adminLinks.map((item) => (
        <Button
          key={item.path}
          asChild
          variant="ghost"
          title={item.label}
          className={path === item.path ? "ops-nav-item active" : "ops-nav-item"}
        >
          <Link to={item.path} onClick={() => setDrawer(false)}>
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
            <FlaskConical />
            <span>
              Isolated training records
              <br />
              No authentication or live data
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
          <div className="flex gap-2 items-center">
            <Button
              variant="outline"
              size="icon"
              title="Undo last change"
              aria-label="Undo last change"
              disabled={!canUndo}
              onClick={undo}
            >
              <Undo2 />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              title="Reset workspace"
              aria-label="Reset workspace"
              onClick={() => setConfirm(true)}
            >
              <RotateCcw />
            </Button>
            <Button asChild variant="outline" className="ops-customer-link">
              <Link to="/">
                Customer site <ArrowUpRight />
              </Link>
            </Button>
          </div>
        </header>
        <div className="ops-training">
          <FlaskConical size={15} />
          <strong>Training workspace — local only</strong>
          <span>No real PII · no server writes · no external sends</span>
        </div>
        <main className="ops-main">
          {(error || notice) && (
            <div
              className={error ? "ops-feedback error" : "ops-feedback"}
              role={error ? "alert" : "status"}
            >
              <span>{error || notice}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Dismiss notification"
                onClick={dismiss}
              >
                <X />
              </Button>
            </div>
          )}
          {!ready ? <p role="status">Loading local training workspace…</p> : <Outlet />}
        </main>
        <footer className="ops-footer">
          <span>{w.audit.length} local audit events</span>
          <span>Production access protection not implemented · publishing blocked</span>
        </footer>
      </div>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="ops-drawer">
          <SheetHeader>
            <SheetTitle>xplore operations</SheetTitle>
            <SheetDescription>Training workspace — local only</SheetDescription>
          </SheetHeader>
          {nav()}
        </SheetContent>
      </Sheet>
      <Confirm
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Reset training workspace?"
        description="Remove all internal training records from this browser. Customer selections and the public catalogue are not changed."
        onConfirm={() => {
          reset();
          setConfirm(false);
        }}
      />
    </div>
  );
}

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
