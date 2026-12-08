# Indexes and integrity

MongoDB provides a unique `_id` index on each collection. The proposed additional indexes below mirror the [manifest](schema-manifest.json). No index is authorized for creation by this document. Preserve compound key order. Validate query plans and partial filters against the selected Atlas version before requesting provisioning approval.

| Collection | Index | Keys | Unique | Partial filter | TTL seconds | Supported query or constraint |
| --- | --- | --- | --- | --- | --- | --- |
| `users` | `email_unique` | `{"email": 1}` | Yes | — | — | Normalized login lookup. |
| `users` | `role_status` | `{"role": 1, "status": 1, "_id": 1}` | No | — | — | Staff roster and status filter. |
| `sessions` | `token_unique` | `{"tokenDigest": 1}` | Yes | — | — | Session lookup. |
| `sessions` | `user_revocation` | `{"userId": 1, "revokedAt": 1}` | No | — | — | Account-wide session revocation. |
| `sessions` | `expires_ttl` | `{"expiresAt": 1}` | No | — | 0 | Asynchronous cleanup; authorization checks deadlines itself. |
| `properties` | `public_id_unique` | `{"publicId": 1}` | Yes | — | — | Public stable slug lookup. |
| `properties` | `published_list` | `{"state": 1, "archived": 1, "locality": 1, "name": 1, "_id": 1}` | No | — | — | Published catalogue locality and name list. |
| `property_ownerships` | `property_onboarding` | `{"propertyId": 1, "archived": 1, "onboardingStatus": 1}` | No | — | — | Property-scoped onboarding queue. |
| `property_ownerships` | `active_grant_unique` | `{"ownerUserId": 1, "propertyId": 1}` | Yes | `{"accessStatus": "Active", "archived": false, "ownerUserId": {"$exists": true}}` | — | One active grant per account/property pair. |
| `units` | `property_code_unique` | `{"propertyId": 1, "code": 1}` | Yes | — | — | Stable unit identifier within property. |
| `units` | `property_rooms` | `{"propertyId": 1, "archived": 1, "roomType": 1}` | No | — | — | Property inventory lookup. |
| `units` | `parent_unit` | `{"parentUnitId": 1}` | No | — | — | Physical grouping review. |
| `availability` | `unit_day_unique` | `{"unitId": 1, "day": 1}` | Yes | — | — | Date window and reservation guard. |
| `enquiries` | `recent` | `{"createdAt": -1, "_id": -1}` | No | — | — | Stable pipeline pagination. |
| `enquiries` | `property_recent` | `{"propertyId": 1, "createdAt": -1}` | No | — | — | Property pipeline. |
| `enquiries` | `stage_assignee` | `{"stage": 1, "assigneeId": 1, "createdAt": -1}` | No | — | — | Assigned or staged queue. |
| `enquiries` | `customer_recent` | `{"customerUserId": 1, "createdAt": -1}` | No | — | — | Authenticated customer-owned enquiries. |
| `enquiries` | `dedupe_unique` | `{"dedupeKey": 1}` | Yes | `{"archived": false, "dedupeKey": {"$exists": true}}` | — | Approved active business duplicate guard. |
| `enquiries` | `intake_unique` | `{"intakeKeyDigest": 1}` | Yes | `{"intakeKeyDigest": {"$exists": true}}` | — | Public submission idempotency when enabled. |
| `rate_rules` | `unit_kind_dates` | `{"unitId": 1, "kind": 1, "archived": 1, "from": 1}` | No | — | — | Coverage and overlap lookup. |
| `rate_rules` | `replacement` | `{"replacesRateRuleId": 1}` | No | — | — | Historical revision lineage. |
| `quotes` | `series_version_unique` | `{"seriesNumber": 1, "version": 1}` | Yes | — | — | Immutable offer version. |
| `quotes` | `enquiry_history` | `{"enquiryId": 1, "createdAt": -1}` | No | — | — | Offer history. |
| `quotes` | `status_expiry` | `{"status": 1, "expiresAt": 1}` | No | — | — | Offer expiry queue. |
| `quotes` | `previous_version_unique` | `{"previousQuoteId": 1}` | Yes | `{"previousQuoteId": {"$exists": true}}` | — | Prevent competing successors for one quote. |
| `bookings` | `unit_arrivals` | `{"unitId": 1, "checkIn": 1}` | No | — | — | Unit booking history. |
| `bookings` | `status_arrivals` | `{"status": 1, "checkIn": 1}` | No | — | — | Arrival reports. |
| `bookings` | `status_departures` | `{"status": 1, "checkOut": 1}` | No | — | — | Departure reports. |
| `bookings` | `quote_booking` | `{"quoteId": 1}` | No | — | — | Quote reservation lookup. |
| `bookings` | `live_enquiry_unique` | `{"enquiryId": 1}` | Yes | `{"status": {"$in": ["Confirmed", "Checked-in", "Checked-out"]}}` | — | Only one non-cancelled booking per enquiry, including checked-out history. |
| `invoices` | `status_due` | `{"status": 1, "dueDate": 1}` | No | — | — | Invoice aging. |
| `invoices` | `booking_documents` | `{"bookingId": 1}` | No | — | — | Reservation document lookup. |
| `invoices` | `number_unique` | `{"number": 1}` | Yes | `{"number": {"$exists": true}}` | — | Preserve issued number uniqueness even on void. |
| `invoices` | `live_quote_kind_unique` | `{"quoteId": 1, "kind": 1}` | Yes | `{"status": {"$in": ["Draft", "Issued"]}}` | — | One non-void document per quote and kind. |
| `payments` | `number_unique` | `{"number": 1}` | Yes | — | — | Immutable ledger number. |
| `payments` | `invoice_ledger` | `{"invoiceId": 1, "businessDate": 1, "_id": 1}` | No | — | — | Invoice ledger ordered by business date. |
| `payments` | `refund_source` | `{"originalPaymentId": 1}` | No | — | — | Prior refunds against a collection. |
| `payments` | `external_reference_unique` | `{"method": 1, "kind": 1, "referenceKey": 1}` | Yes | `{"referenceKey": {"$exists": true}}` | — | Only when approved sources guarantee a stable unique reference. |
| `tasks` | `assigned_due` | `{"status": 1, "assigneeId": 1, "dueOn": 1}` | No | — | — | Assigned and overdue queues. |
| `tasks` | `enquiry_tasks` | `{"enquiryId": 1}` | No | — | — | Related work items. |
| `cohorts` | `approval_arrival` | `{"approval": 1, "checkIn": 1}` | No | — | — | Relocation approval queue. |
| `cohorts` | `property_arrival` | `{"propertyId": 1, "checkIn": 1}` | No | — | — | Property relocation plan. |
| `cohorts` | `cohort_quote` | `{"quoteId": 1}` | No | — | — | Offer-linked group lookup. |
| `counters` | `series_unique` | `{"series": 1}` | Yes | — | — | Atomic series lookup. |
| `settings` | `key_unique` | `{"key": 1}` | Yes | — | — | One operations settings record. |
| `audit_events` | `entity_history` | `{"entityType": 1, "entityId": 1, "createdAt": -1}` | No | — | — | Entity audit history. |
| `audit_events` | `actor_history` | `{"actorUserId": 1, "createdAt": -1}` | No | — | — | Actor audit history. |
| `audit_events` | `command_replay_unique` | `{"actorUserId": 1, "action": 1, "commandKeyDigest": 1}` | Yes | `{"actorUserId": {"$exists": true}, "commandKeyDigest": {"$exists": true}}` | — | Guard exact successful staff command replay. |

Apply session deadlines in authorization because TTL cleanup is asynchronous. Limit active ownership to one grant per user/property pair. Use a transaction to touch the relevant booking, unit/day or invoice guard and append related records. Conditional updates and unique keys protect capacity, competing confirmations, issued numbers and eligible ledger entries. A missing day stays unknown. Successful command replay is scoped to actor, action and idempotency key, and a different payload conflicts. Keep transactions short and preserve issued document snapshots.
