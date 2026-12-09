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
  | "rate_rules.approve"
  | "rate_rules.view"
  | "quotes.create"
  | "quotes.view"
  | "quotes.approve"
  | "quotes.share"
  | "bookings.view"
  | "bookings.manage"
  | "finance.view"
  | "finance.draft"
  | "finance.collect"
  | "finance.issue"
  | "finance.adjust"
  | "tasks.view"
  | "tasks.manage"
  | "cohorts.view"
  | "cohorts.manage"
  | "cohorts.approve"
  | "settings.view"
  | "settings.manage"
  | "reports.view";

interface RolePolicy {
  portal: Portal;
  permissions: readonly Permission[];
}

/**
 * Four-role matrix. Staff run daily operations; approvals, publishing, archiving, access grants,
 * issuing documents, money adjustments, accounts and system settings stay with the Super Admin.
 * Permissions come only from the stored role; a "Sign in as" claim never grants anything.
 */
const staffPermissions = [
  "properties.view",
  "properties.create",
  "properties.edit",
  "properties.review",
  "ownership.view",
  "ownership.manage",
  "ownership.review",
  "units.view",
  "units.create",
  "units.edit",
  "enquiries.view",
  "enquiries.manage",
  "availability.view",
  "availability.manage",
  "rate_rules.view",
  "rate_rules.manage",
  "quotes.create",
  "quotes.view",
  "quotes.share",
  "bookings.view",
  "bookings.manage",
  "finance.view",
  "finance.draft",
  "finance.collect",
  "tasks.view",
  "tasks.manage",
  "cohorts.view",
  "cohorts.manage",
  "settings.view",
  "reports.view",
] as const satisfies readonly Permission[];

const superAdminOnly = [
  "accounts.list",
  "accounts.create",
  "accounts.edit",
  "accounts.reset",
  "accounts.activate",
  "accounts.deactivate",
  "accounts.revoke",
  "credentials.change",
  "properties.publish",
  "properties.archive",
  "ownership.grant",
  "ownership.revoke",
  "units.archive",
  "rate_rules.approve",
  "quotes.approve",
  "finance.issue",
  "finance.adjust",
  "cohorts.approve",
  "settings.manage",
] as const satisfies readonly Permission[];

const roles = {
  Customer: { portal: "External", permissions: ["enquiries.create", "enquiries.view"] },
  "Property Owner": { portal: "External", permissions: [] },
  "Super Admin": { portal: "Company", permissions: [...superAdminOnly, ...staffPermissions] },
  Staff: { portal: "Company", permissions: staffPermissions },
} satisfies Record<Role, RolePolicy>;

export const managedRoles = ["Property Owner", "Staff"] as const;
/** Company roles that can hold work (enquiry and task assignees). */
export const companyRoles = ["Super Admin", "Staff"] as const;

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
