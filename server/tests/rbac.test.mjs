import assert from "node:assert/strict";
import { test } from "node:test";
import { requireAuthentication, requireRole } from "../dist/auth/middleware.js";
import {
  canUsePortal,
  hasPermission,
  hasResourceAccess,
  permissionsFor,
} from "../dist/auth/policy.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";

test("the four manifest roles are isolated by portal and unapproved permissions are denied", () => {
  const manifest = loadSchemaManifest();
  for (const role of manifest.roles) {
    for (const [portal, { roles }] of Object.entries(manifest.portals)) {
      assert.equal(canUsePortal(role, portal), roles.includes(role));
      const full = { userId: "synthetic", role, portal, purpose: "Full" };
      assert.equal(
        hasPermission(full, "accounts.create"),
        role === "Super Admin" && portal === "Company",
      );
      for (const permission of [
        "bookings.create",
        "properties.unapproved",
        "ownership.unapproved",
        "units.unapproved",
      ]) {
        assert.equal(hasPermission(full, permission), false, `${role} ${portal} ${permission}`);
      }
      assert.deepEqual(permissionsFor(role, portal, "PasswordChange"), []);
    }
  }
  assert.deepEqual(permissionsFor("__proto__", "Company", "Full"), []);
});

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
];
const staffAllowed = [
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
];

test("exactly four roles exist and the approved Staff and Super Admin matrix holds", () => {
  const manifest = loadSchemaManifest();
  assert.deepEqual([...manifest.roles].sort(), [
    "Customer",
    "Property Owner",
    "Staff",
    "Super Admin",
  ]);
  assert.deepEqual([...manifest.portals.Company.roles].sort(), ["Staff", "Super Admin"]);
  assert.deepEqual([...manifest.superAdminManagedRoles].sort(), ["Property Owner", "Staff"]);
  assert.ok(!manifest.superAdminAccountActions.includes("issueTemporaryPassword"));
  for (const old of ["Operator", "Manager", "Reviewer"]) {
    assert.ok(!manifest.roles.includes(old));
    assert.deepEqual(permissionsFor(old, "Company", "Full"), []);
    assert.equal(canUsePortal(old, "Company"), false);
  }
  const staff = { userId: "synthetic", role: "Staff", portal: "Company", purpose: "Full" };
  const admin = { ...staff, role: "Super Admin" };
  assert.deepEqual(
    [...permissionsFor("Staff", "Company", "Full")].sort(),
    [...staffAllowed].sort(),
  );
  for (const permission of staffAllowed) assert.equal(hasPermission(admin, permission), true);
  for (const permission of superAdminOnly) {
    assert.equal(hasPermission(staff, permission), false, `Staff ${permission}`);
    assert.equal(hasPermission(admin, permission), true, `Super Admin ${permission}`);
  }
  assert.deepEqual(permissionsFor("Staff", "External", "Full"), []);
  assert.deepEqual(permissionsFor("Property Owner", "Company", "Full"), []);
});

test("authentication and role middleware reject missing, foreign-portal and restricted principals", async () => {
  const res = { locals: {} };
  const req = {};
  let passed = 0;
  let denied = 0;
  const next = () => passed++;
  const admin = {
    user: { _id: "synthetic", role: "Super Admin" },
    session: { portal: "Company", purpose: "Full" },
  };
  const requireAdmin = requireRole(["Super Admin"], async () => denied++);
  await assert.rejects(requireAdmin(req, res, next), { code: "AUTH_REQUIRED" });
  await assert.rejects(requireAuthentication("External", async () => admin)(req, res, next), {
    code: "AUTH_REQUIRED",
  });
  await requireAuthentication("Company", async () => admin)(req, res, next);
  await requireAdmin(req, res, next);
  admin.session.purpose = "PasswordChange";
  await assert.rejects(requireAdmin(req, res, next), { code: "FORBIDDEN" });
  assert.equal(passed, 2);
  assert.equal(denied, 1);
});

test("resource checks require a permission and a resource grant", async () => {
  const admin = { userId: "synthetic", role: "Super Admin", portal: "Company", purpose: "Full" };
  const grant = async (actor, id) => actor.userId === "synthetic" && id === "allowed";
  assert.equal(await hasResourceAccess(admin, "accounts.edit", "allowed", grant), true);
  assert.equal(await hasResourceAccess(admin, "accounts.edit", "other", grant), false);
  assert.equal(
    await hasResourceAccess(admin, "properties.unapproved", "allowed", async () => assert.fail()),
    false,
  );
});
