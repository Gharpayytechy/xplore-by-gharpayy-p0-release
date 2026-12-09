# Database governance

These rules apply to every contributor and coding agent. The [schema manifest](schema-manifest.json) records architecture proposals. Implement or provision only the collections and schema changes that have explicit approval. The current approved baseline contains all 17 manifest collections on the dedicated local replica set. Production provisioning remains separately gated by the manifest authorization flag.

## Change control

1. Use MongoDB as the only database. Use an isolated local MongoDB Community replica set for development and MongoDB Atlas for production. Inspect the manifest, the existing canonical models when available, the affected relationships and the relevant queries before starting a persistent feature.
2. Reuse an existing collection or field when its meaning matches. Maintain one canonical Mongoose model per authorized collection and access it through the canonical model registry. Keep persistence schemas distinct from frontend form state and API Zod contracts.
3. Request explicit approval before creating or duplicating a collection or model, adding, renaming or removing a persistent field, or changing a relationship, index, validator, lifecycle or migration. Explain the business requirement, reuse options, integrity impact, compatibility and rollback. Stop the affected work until approval is obtained. A page, action, status or report only warrants a collection if a separate persistent entity is justified and approved.
4. Never execute unauthorized migrations or destructive database operations. Use separately authorized provisioning with a reviewed change plan. For approved changes, preserve compatibility, test against synthetic data and stage schema changes before changing writers or enforcing new constraints on existing documents.

## Enforcement when the backend is implemented

| Control | Required behavior |
| --- | --- |
| Collection allowlist and registry | Bind one model to one explicit authorized collection name. Reject registrations outside approved scope, duplicate models and application access that bypasses the registry. The review baseline and the environment's provisioning authorization are separate controls. |
| Strict validation | Use Mongoose strict mode set to `"throw"`, typed subdocuments and controlled update paths. Validate REST input with Zod before building selectors and restrict query/update keys. Use approved MongoDB collection validators to reject invalid persisted shapes. Enforce reference and transition invariants in guarded services. |
| Creation and indexes | Disable Mongoose `autoCreate` and `autoIndex` on the production connection and schemas. Apply collection creation, validators and indexes only through separately authorized provisioning. Block startup DDL, `syncIndexes()` and implicit collection creation through uncontrolled writes. |
| Database permissions | Use collection-specific runtime grants limited to approved operations. Reserve schema and index privileges for the provisioning identity. Enforce append-only application permissions for payments and audit events where supported by the approved workflow. |
| Contract tests | Compare registered collections, model uniqueness, leaf fields, types, defaults, enums, relationships, validators and indexes to the approved manifest. Fail CI on drift or unapproved namespace writes. Test authorization, concurrent writes and migration compatibility against a synthetic replica set. |
| Review | Treat changes to the manifest and provisioning as approval-gated. Update derived documentation and tests in the same approved change. Preserve issuances and audit history. |

The manifest is authoritative when a view differs. Resolve inconsistencies before implementation rather than interpreting a documentation discrepancy as approval.

The manifest names the production deployment target. Local replica-set initialization configures topology only. The same model, schema and provisioning approval rules apply to the local application database.

## Cross-record and transactional constraints

MongoDB JSON Schema validates one document at a time. Services must enforce cross-record rules such as reference existence and same-property ownership, non-overlapping availability and bookings, state-transition authorization, counter allocation, payment idempotency, invoice totals, and transactional audit/event coupling. These rules must use the canonical models and approved transactions; they are not a reason to weaken document validators or introduce additional collections.
