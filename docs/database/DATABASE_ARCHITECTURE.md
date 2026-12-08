# Xplore database architecture

## Scope and approval

MongoDB is Xplore’s only database. Development uses a dedicated, loopback-only MongoDB Community replica set and the `xplore_dev` database name. The canonical manifest names MongoDB Atlas as the production deployment target. Phase 1 records exactly 17 baseline collection names and six account roles. The [schema manifest](schema-manifest.json) is the canonical machine-readable proposal for fields, types, defaults, constraints and relationships. Its provisioning flag is false. A collection name in the baseline does not authorize a schema, collection, index or migration to be deployed.

The starting evidence is the database requirements and existing business functionality audits for branch `featsidyojit` at `89a3193`. The current frontend uses a sourced public catalogue, device-local customer preferences and plans, WhatsApp handoffs, and a browser-local operations and finance training workspace. Training roles, statuses, payments and reservations are not production records. No training or customer browser data is approved for import.

## Identity and access

| Portal | Exact roles | Persistence |
| --- | --- | --- |
| External login UI | Customer, Property Owner | `users` and `sessions` |
| Company login UI | Super Admin, Operator, Manager, Reviewer | `users` and `sessions` |

The two login UIs use separate backend portal checks and one identity store. Super Admin creates and manages Property Owner, Operator, Manager and Reviewer accounts, assigns their permitted roles, issues temporary passwords, resets passwords and activates or deactivates accounts. This authority does not imply a finance, publication or customer account permission. Store only encoded password hashes. The proposed first-login flow consumes an expiring temporary credential into a restricted password-change session, then requires a permanent password before ordinary access. Verify the flow and delivery policy before implementation.

Property Owner access must resolve a matching active `property_ownerships` grant. A completed checklist alone does not grant access. Customer private data requires a verified account link and approved projection. The detailed role matrix, registration and exact portal locations remain pending.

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
| identity | Approve login identifier and verification, one-role account policy, cross-portal identity and initial Super Admin bootstrap. |
| registration | Approve Customer registration, recovery, profile persistence, historical enquiry linking and private customer access. |
| permissions | Approve the complete six-role permission matrix, staff scopes, grant authority and financial separation of duties. |
| credentials | Approve temporary-password delivery, expiry, reset and restricted first-login flow, session deadlines, MFA and CSRF deployment policy. |
| portals | Approve route locations, origin/cookie topology and access controls for the two required portal UIs. |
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
