import type { Portal, Purpose, Role } from "./models.ts";

export type Permission =
  | "accounts.list"
  | "accounts.create"
  | "accounts.edit"
  | "accounts.reset"
  | "accounts.activate"
  | "accounts.deactivate"
  | "accounts.revoke"
  | "credentials.change"
  | "properties.view"
  | "properties.create"
  | "properties.edit"
  | "properties.review"
  | "properties.publish"
  | "properties.archive"
  | "ownership.view"
  | "ownership.manage"
  | "ownership.review"
  | "ownership.grant"
  | "ownership.revoke"
  | "units.view"
  | "units.create"
  | "units.edit"
  | "units.archive"
  | "enquiries.create"
  | "enquiries.view"
  | "enquiries.manage"
  | "availability.manage"
  | "availability.view"
  | "rate_rules.manage"
  | "rate_rules.view"
  | "quotes.create"
  | "quotes.view"
  | "quotes.manage"
  | "bookings.view"
  | "bookings.manage"
  | "finance.view"
  | "finance.manage"
  | "tasks.view"
  | "tasks.manage"
  | "cohorts.view"
  | "cohorts.manage"
  | "settings.view"
  | "settings.manage"
  | "reports.view";

interface RolePolicy {
  portal: Portal;
  permissions: readonly Permission[];
}

const roles = {
  Customer: { portal: "External", permissions: ["enquiries.create", "enquiries.view"] },
  "Property Owner": { portal: "External", permissions: [] },
  "Super Admin": {
    portal: "Company",
    permissions: [
      "accounts.list",
      "accounts.create",
      "accounts.edit",
      "accounts.reset",
      "accounts.activate",
      "accounts.deactivate",
      "accounts.revoke",
      "credentials.change",
      "properties.view",
      "properties.create",
      "properties.edit",
      "properties.review",
      "properties.publish",
      "properties.archive",
      "ownership.view",
      "ownership.manage",
      "ownership.review",
      "ownership.grant",
      "ownership.revoke",
      "units.view",
      "units.create",
      "units.edit",
      "units.archive",
      "enquiries.view",
      "enquiries.manage",
      "availability.view",
      "availability.manage",
      "rate_rules.view",
      "rate_rules.manage",
      "quotes.create",
      "quotes.view",
      "quotes.manage",
      "bookings.view",
      "bookings.manage",
      "finance.view",
      "finance.manage",
      "tasks.view",
      "tasks.manage",
      "cohorts.view",
      "cohorts.manage",
      "settings.view",
      "settings.manage",
      "reports.view",
    ],
  },
  Operator: {
    portal: "Company",
    permissions: [
      "properties.view",
      "ownership.view",
      "units.view",
      "enquiries.view",
      "availability.view",
      "rate_rules.view",
    ],
  },
  Manager: {
    portal: "Company",
    permissions: [
      "properties.view",
      "properties.create",
      "properties.edit",
      "properties.review",
      "properties.publish",
      "properties.archive",
      "ownership.view",
      "ownership.manage",
      "ownership.review",
      "units.view",
      "units.create",
      "units.edit",
      "units.archive",
      "enquiries.view",
      "enquiries.manage",
      "availability.view",
      "availability.manage",
      "rate_rules.view",
      "rate_rules.manage",
      "quotes.create",
      "quotes.view",
      "quotes.manage",
      "bookings.view",
      "bookings.manage",
      "finance.view",
      "finance.manage",
      "tasks.view",
      "tasks.manage",
      "cohorts.view",
      "cohorts.manage",
      "settings.view",
      "settings.manage",
      "reports.view",
    ],
  },
  Reviewer: {
    portal: "Company",
    permissions: [
      "properties.view",
      "properties.review",
      "ownership.view",
      "ownership.review",
      "units.view",
      "enquiries.view",
      "availability.view",
      "rate_rules.view",
      "quotes.view",
      "bookings.view",
    ],
  },
} satisfies Record<Role, RolePolicy>;

export const managedRoles = ["Property Owner", "Operator", "Manager", "Reviewer"] as const;

function rolePolicy(role: unknown): RolePolicy | undefined {
  return typeof role === "string" && Object.hasOwn(roles, role) ? roles[role as Role] : undefined;
}

export function canUsePortal(role: unknown, portal: Portal): boolean {
  return rolePolicy(role)?.portal === portal;
}

export function permissionsFor(
  role: unknown,
  portal: Portal,
  purpose: Purpose,
): readonly Permission[] {
  const policy = rolePolicy(role);
  return policy?.portal === portal && purpose === "Full" ? policy.permissions : [];
}

export interface Principal {
  userId: string;
  role: Role;
  portal: Portal;
  purpose: Purpose;
}

export function hasPermission(principal: Principal, permission: Permission): boolean {
  return permissionsFor(principal.role, principal.portal, principal.purpose).includes(permission);
}

// Future resource checks require both a permission and an explicit grant from trusted storage.
export async function hasResourceAccess(
  principal: Principal,
  permission: Permission,
  resourceId: string,
  hasGrant: (principal: Principal, resourceId: string) => Promise<boolean>,
): Promise<boolean> {
  return hasPermission(principal, permission) && (await hasGrant(principal, resourceId)) === true;
}
