# Relationships

The [manifest](schema-manifest.json) is canonical. Each row shows the referencing collection and the target. The service must validate reference eligibility and protect against concurrent archival or state changes when they affect an invariant. Retain historical references rather than cascading deletion.

| Source | Field | Target | Cardinality | Presence | Lifecycle and integrity |
| --- | --- | --- | --- | --- | --- |
| `users` | `createdByUserId` | `users` | many-to-one | conditional | Preserve provisioning actor on deactivation. |
| `sessions` | `userId` | `users` | many-to-one | required | Revoke on account changes; expiry may remove sessions. |
| `property_ownerships` | `propertyId` | `properties` | many-to-one | required | Archive or revoke without cascading deletion. |
| `property_ownerships` | `ownerUserId` | `users` | many-to-one | conditional | Must be Property Owner for a grant. Keep history after deactivation. |
| `property_ownerships` | `grantedByUserId` | `users` | many-to-one | conditional | Retain grant attribution. |
| `units` | `propertyId` | `properties` | many-to-one | required | Block incompatible archival or changes while reservations exist. |
| `units` | `parentUnitId` | `units` | many-to-one | optional | Same property and no cycles. Gate overlapping stock. |
| `availability` | `unitId` | `units` | many-to-one | required | Retain or expire only under approved history policy. |
| `enquiries` | `customerUserId` | `users` | many-to-one | optional | Verified customer ownership; never infer by matching profile data. |
| `enquiries` | `assigneeId` | `users` | many-to-one | optional | Eligible company account; preserve assignment history. |
| `enquiries` | `propertyId` | `properties` | many-to-one | optional | Required for property-specific qualification. |
| `rate_rules` | `unitId` | `units` | many-to-one | required | Keep historical source rules for applied snapshots. |
| `rate_rules` | `approvedBy` | `users` | many-to-one | conditional | Preserve historical approver. |
| `rate_rules` | `replacesRateRuleId` | `rate_rules` | many-to-one | optional | Same-unit predecessor; preserve history. |
| `quotes` | `enquiryId` | `enquiries` | many-to-one | required | The enquiry owns the offer lineage. |
| `quotes` | `unitId` | `units` | many-to-one | required | Must agree with property and enquiry. |
| `quotes` | `approvedBy` | `users` | many-to-one | conditional | Retain account attribution. |
| `quotes` | `previousQuoteId` | `quotes` | one-to-one | conditional | Same series and adjacent version. At most one successor. |
| `quotes` | `snapshot.appliedRates[].rateRuleId` | `rate_rules` | many applied-rate items to one source per item | required | Per embedded rate item; snapshot owns historical values. |
| `bookings` | `enquiryId` | `enquiries` | many-to-one | required | One non-cancelled booking per enquiry; keep history. |
| `bookings` | `quoteId` | `quotes` | many-to-one | required | Keep original offer and eligibility evidence. |
| `bookings` | `unitId` | `units` | many-to-one | required | Reserve only confirmed capacity. |
| `invoices` | `quoteId` | `quotes` | many-to-one | required | Keep source offer and issued values. |
| `invoices` | `bookingId` | `bookings` | many-to-one | conditional | Required for Invoice; optional for Pro forma. |
| `invoices` | `snapshot.appliedRates[].rateRuleId` | `rate_rules` | many applied-rate items to one source per item | required | Per embedded rate item; preserve frozen rates. |
| `payments` | `invoiceId` | `invoices` | many-to-one | required | Preserve invoice ledger relationship. |
| `payments` | `recordedBy` | `users` | many-to-one | required | Retain recorded actor. |
| `payments` | `originalPaymentId` | `payments` | many-to-one | conditional | Same-invoice collection if approved for refunds. |
| `tasks` | `assigneeId` | `users` | many-to-one | required | Reassign as approved on deactivation. |
| `tasks` | `enquiryId` | `enquiries` | many-to-one | optional | Keep related history. |
| `cohorts` | `propertyId` | `properties` | many-to-one | optional | Property may be unknown while planning. |
| `cohorts` | `quoteId` | `quotes` | many-to-one | optional | Required on approval; match property when selected. |
| `audit_events` | `actorUserId` | `users` | many-to-one | conditional | Optional for approved system/public actor; retain history. |
| `audit_events` | `entityId` | `polymorphic` | many-to-one | conditional | Require paired allowlisted entityType for targeted events; retain even after approved retention actions on targets. |
| `audit_events` | `result.entityId` | `polymorphic` | many-to-one | conditional | Acknowledgment points to the recorded audit target; no private response payload. |

Audit targets are restricted to an approved entity-type allowlist and paired with the matching ID. Published catalogue facts stay on properties. Quotes and invoices embed the bounded historical values required to reconstruct the offer or issued document. A reference into a snapshot is evidence of lineage.
