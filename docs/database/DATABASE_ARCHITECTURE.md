# Xplore database architecture

## Scope and approval

MongoDB is Xplore’s only database. Development uses a dedicated, loopback-only MongoDB Community replica set and the `xplore_dev` database name. The canonical manifest names MongoDB Atlas as the production deployment target. Phase 1 records exactly 17 baseline collection names and six account roles. The [schema manifest](schema-manifest.json) is the canonical machine-readable contract for fields, types, defaults, constraints and relationships. Phase 5 authorizes `users`, `sessions`, `properties`, `property_ownerships`, `units`, and `audit_events` on the local development replica set. The remaining 11 schemas are proposed. A collection name in the baseline does not authorize a schema, collection, index or migration to be deployed.

The starting evidence is the database requirements and existing business functionality audits for branch `featsidyojit` at `89a3193`. The current frontend uses a sourced public catalogue, device-local customer preferences and plans, WhatsApp handoffs, and a browser-local operations and finance training workspace. Training roles, statuses, payments and reservations are not production records. No training or customer browser data is approved for import.

## Identity and access

| Portal | Exact roles | Persistence |
| --- | --- | --- |
| External login UI | Customer, Property Owner | `users` and `sessions` |
| Company login UI | Super Admin (one), Staff (many) | `users` and `sessions` |

The two login UIs use separate backend portal checks and one identity store. Company Sign In at `/admin/login` also signs in Property Owners: they choose "Sign in as", and the server checks that claim against the stored role. Their sessions stay on the External portal, and they land in the restricted `/owner` workspace. Company Sign In offers Super Admin, Staff and Property Owner; Customer Sign In at `/login` is Customer only. Super Admin creates and manages Property Owner and Staff accounts, assigns their permitted roles, sets their passwords, and activates or deactivates accounts. This authority does not imply a finance, publication or customer account permission. Store only encoded password hashes. External sessions have a maximum of seven days and company sessions a maximum of 24 hours.

### Credential policy for managed accounts

| Action | Who | Effect |
| --- | --- | --- |
| Create account | Super Admin (`accounts.create`) | Super Admin enters the initial password and its confirmation, minimum 12 characters. The account is stored with a hashed Permanent credential and has no first-login change. No temporary password is generated or returned. |
| Set new password | Super Admin (`accounts.reset`) | Super Admin enters and confirms a replacement password. It replaces any Permanent or legacy Temporary credential, is stored as Permanent, revokes all of the user's sessions and is audited as `account.reset`. |
| Change own password | Super Admin only (`credentials.change`) | Requires the current password and revokes the user's other sessions. Property Owner and Staff do not hold `credentials.change`: the API returns 403 and the UI hides the form. Customer behaviour is unchanged. |

Plaintext passwords are never logged, audited or returned by the API. Login rate limiting applies to sign-in and password changes.

**Legacy temporary credentials.** No new temporary credentials are issued. A previously issued temporary credential is never changed silently. Until it expires (24 hours), it still opens the original single-use, 10-minute first-login change session. After it expires, or if it was consumed without being changed, only a Super Admin Set New Password restores access. The `credentialState` values and `temporaryPasswordExpiresAt` stay in the schema for these records. The obsolete `issueTemporaryPassword` action has been removed from the manifest's `superAdminAccountActions` (approved decision D8).

### Four-role permission matrix

Permissions are derived on every request from the stored role (`server/src/auth/policy.ts`); the "Sign in as" choice is only a claim checked against it. Every row is enforced by the API, and the console hides what a role cannot do. The retired Operator, Manager and Reviewer roles are rejected by the login schema, the account APIs and the `users` validator.

| Area | Staff | Super Admin only |
| --- | --- | --- |
| Accounts and passwords | — | List, create, edit, set new password, activate, deactivate, revoke sessions; change own password |
| Properties | View, create, edit, send for review (`properties.view/create/edit/review`) | Publish, archive |
| Ownership | View, onboarding edits (audited), link and unlink owners, verification checks (`ownership.view/manage/review`) | Grant and revoke owner access |
| Rooms and beds | View, create, edit (`units.view/create/edit`) | Archive |
| Enquiries | View and manage every enquiry, including guest name and contact number; assign to any active Super Admin or Staff (`enquiries.view/manage`) | — |
| Availability | View and manage | — |
| Pricing | View, create and edit draft rate rules (`rate_rules.manage`) | Approve rate rules (`rate_rules.approve`) |
| Quotations | Create, edit and revise drafts; share approved quotations (`quotes.create`, `quotes.share`) | Approve; grant custom pricing (`quotes.approve`) |
| Bookings | View and manage | — |
| Invoices and payments | View; create and edit draft documents (`finance.draft`); record collections (`finance.collect`) | Issue and void (`finance.issue`); refunds and credits (`finance.adjust`) |
| Tasks | View and manage | — |
| Cohorts | View, create and edit requests (`cohorts.manage`) | Approve and decline (`cohorts.approve`) |
| Reports | Read-only, including financial summaries | — |
| Settings | View non-restricted settings | Modify; restricted finance settings |

There is a single Super Admin approval step with no maker-checker (D6). The assignee directory (`GET /staff/directory`) returns only the IDs and names of company accounts. It is searched, paged and resolved by ID on the server, so assignee lists have no size cap.

Property Owner access must resolve a matching active `property_ownerships` grant. A completed checklist alone does not grant access. Customer private data requires a verified account link and approved projection. Local Customer registration and the two portal routes are implemented. Property Owner grants and live business permissions are pending.

## Storage boundaries

- Keep one canonical Mongoose model per collection. Keep the staff roster and authorization policy separate from editable operational settings.
- Preserve public property IDs and photo provenance. Keep unknown public availability and exact quotes separate from training or internal data. Availability records represent specific dates and unit capacity.
- Use Gregorian business dates in Asia/Kolkata and an exclusive checkout. Store real timestamps as UTC BSON dates. Use safe integer paise for monetary amounts and retain approved offer and issued document values in bounded snapshots.
- Use append-only payment and audit history. Credit adjusts charges while refund records a cash movement. Derive reports, dashboards, live balances and remaining capacity from authoritative records and guarded counters.
- Keep search state, draft forms, WhatsApp message text, funnel markers, shortlist and unsent plans local unless a new persistence requirement is approved. A WhatsApp click is not evidence of delivery.
- The field, relationship and index references mirror the canonical manifest. Use [Collections](COLLECTIONS.md), [Data dictionary](DATA_DICTIONARY.md), [Relationships](RELATIONSHIPS.md), [Indexes](INDEXES.md) and [Database rules](DATABASE_RULES.md) for review.

## Pending approval

| Decision | Approval needed |
| --- | --- |
| identity | Approve production email verification and identity operations. |
| registration | Approve recovery, profile persistence beyond identity, historical enquiry linking and private customer access. |
| permissions | Four-role matrix approved and implemented (D1–D6). Revisit maker-checker if financial separation of duties is required later. |
| credentials | Approve the secure channel for passing Super Admin-set passwords to account holders, MFA and CSRF deployment policy. |
| portals | Approve production origin and cookie topology. |
| ownership | Approve co-owners, grant/revoke authority, readiness prerequisites and what owners may see or edit. |
| publication | Approve catalogue publishing authority, provenance review and transition from static sourced data. |
| stock | Approve the room/bed overlap and physical stock policy, capacity limits and reservation count reconciliation. |
| extensions | Approve rules for already-started extensions, new approved quotes, cancellation release and early checkout. |
| finance | Approve issuer verification, tax and rounding rules, amounts, numbering, refund source, deposit handling and financial approval policy. |
| intake | Approve explicit enquiry/campaign intake, notice/consent, allowed private fields and attribution. |
| dedupe | Approve channel-specific dedupe identity and retry window. Never dedupe solely by alias. |
| retention | Approve personal data handling, visibility, retention, archival/anonymization, audit storage and exports. |
| limits | Approve exact production payload/array bounds, supported limits and operational configuration defaults. |
| sync | Approve whether saved properties, comparisons, profiles or unsent plans ever synchronize. They stay local in the audited checkout. |
