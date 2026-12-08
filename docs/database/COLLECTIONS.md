# Collection baseline

The [manifest](schema-manifest.json) fixes the 17 names and reserves one canonical Mongoose model name per collection. `users`, `sessions`, `properties`, `property_ownerships`, `units`, and `audit_events` are approved for local Phase 5 provisioning. The other 11 schemas remain proposed.

| Collection | Model | Responsibility | Lifecycle | Pending decisions |
| --- | --- | --- | --- | --- |
| `users` | `User` | Shared identity, staff assignments and account administration. | Deactivate without deleting historical references. Role, credential and activation changes are audited. | production verification and business permissions |
| `sessions` | `Session` | Revocable sessions for both login portals. | Reject expired or revoked sessions immediately; TTL asynchronously removes expired rows. | credentials, portals |
| `properties` | `Property` | Single sourced catalogue and staff property record. | Publish explicitly after review. Archive only when active dependencies permit; retain historical references. | publication, limits |
| `property_ownerships` | `PropertyOwnership` | Property-scoped onboarding and explicit owner authorization. | Archive onboarding or revoke access without erasing grant history. Regrant proposal uses a new record. | ownership, permissions, retention |
| `units` | `Unit` | One room/bed stock identity and capacity pool per saleable unit. | Prevent archival and structural changes that conflict with reservations. | stock, limits |
| `availability` | `AvailabilityCell` | One guarded inventory record per unit and occupied day. | Missing date means Unknown. Prevent changes that invalidate reserved stock; retention pending. | stock, retention |
| `enquiries` | `Enquiry` | Unified pipeline for explicit customer, staff, owner and campaign intent. | Typed transitions; archive without orphaning downstream records. Do not infer WhatsApp delivery. | intake, dedupe, retention, limits, registration |
| `rate_rules` | `RateRule` | Date-effective approved pricing revisions. | Preserve prior values used by offers. Replace or archive overlapping same-kind revisions through guarded actions. | finance, permissions |
| `quotes` | `Quote` | Versioned approved offers and immutable pricing snapshots. | Preserve historical offers. Compute Expired from expiresAt; a manually shared flag is not delivery. | finance, permissions |
| `bookings` | `Booking` | One explicitly confirmed reservation with guarded lifecycle. | Confirm, extend or cancel with calendar changes in one transaction. Preserve history; checked-out remains counted under current training behavior. | stock, extensions, permissions |
| `invoices` | `Invoice` | Durable Invoice and Pro forma records with issued snapshots. | Issue explicitly. Preserve issued number/content on void; changes go through approved ledger actions. | finance, permissions, retention |
| `payments` | `LedgerEntry` | Append-only collection, refund and credit entries against invoices. | No edits or deletion through ordinary workflows. Guard invoice and recompute eligibility in the same transaction. | finance, permissions, retention |
| `tasks` | `Task` | Independently assigned staff tasks and due dates. | Complete or archive locally modeled work; retain history under approved retention. | permissions, retention |
| `cohorts` | `Cohort` | Shared relocation cohorts and offer-linked approval. | Preserve group and approval history. Archive with audit. | permissions, retention |
| `counters` | `Counter` | Atomic numbering by approved series. | Increment within issuing transaction. Preserve issued numbers after void; no reset through settings. | finance |
| `settings` | `Settings` | Bounded editable operational and approved finance configuration. | One audited singleton. Authorization policy and staff roster remain outside settings. | permissions, finance, limits |
| `audit_events` | `AuditEvent` | Append-only authentication and account-management history. | Never edit through application workflow. Retention and export policy require approval. | retention, permissions, limits |
