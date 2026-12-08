# Data dictionary

This field reference mirrors [the canonical manifest](schema-manifest.json). All shapes are proposed. A dash means there is no default. Omit missing optional values. Dots identify embedded paths and `[]` identifies array items. Presence on item fields applies to an existing item. Date-only strings use the business calendar and instants use BSON dates. Approval-dependent limits and behavior are tracked in [the architecture decisions](DATABASE_ARCHITECTURE.md#pending-approval).

## `users`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `email` | `string` | `String` | Required | — | Normalize and bound email; unique if email is approved as login identifier. Sensitive. | Login identifier. | Phase 1 requirements and database requirements audit (conversation) |
| `displayName` | `string` | `String` | Required | — | Bounded label. | Account and operator display. | [src/features/explore/state/local-profile.tsx](../../src/features/explore/state/local-profile.tsx) |
| `role` | `string` | `String` | Required | — | Exactly the root roles enum; server assigned. Values: `Customer`, `Property Owner`, `Super Admin`, `Operator`, `Manager`, `Reviewer`. | Account role. | Phase 1 requirements and database requirements audit (conversation) |
| `status` | `string` | `String` | Required | `Pending` | Allowed values listed in enum. Values: `Pending`, `Active`, `Inactive`. | Account access state. | Phase 1 requirements and database requirements audit (conversation) |
| `passwordHash` | `string` | `String` | Conditional | — | Encoded Argon2id; required for usable credentials; exclude from DTOs. Sensitive. | Password verifier. | Phase 1 requirements and database requirements audit (conversation) |
| `credentialState` | `string` | `String` | Required | `Unset` | Allowed values listed in enum. Only guarded credential transitions; ChangePending has no usable password hash. Values: `Unset`, `Temporary`, `ChangePending`, `Permanent`. | Credential lifecycle. | Phase 1 requirements and database requirements audit (conversation) |
| `temporaryPasswordExpiresAt` | `date` | `Date` | Conditional | — | Required for Temporary. | Temporary credential expiry. | Phase 1 requirements and database requirements audit (conversation) |
| `passwordChangedAt` | `date` | `Date` | Optional | — | Set when permanent password changes. | Credential change instant. | Phase 1 requirements and database requirements audit (conversation) |
| `createdByUserId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Authorized provisioning actor where applicable. Immutable. | Account provisioning attribution. | Phase 1 requirements and database requirements audit (conversation) |

## `sessions`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `userId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Account must remain eligible. Immutable. | Session subject. | Phase 1 requirements and database requirements audit (conversation) |
| `tokenDigest` | `string` | `String` | Required | — | Unique digest of high-entropy token; never store raw token. Immutable. Sensitive. | Session verifier. | Phase 1 requirements and database requirements audit (conversation) |
| `portal` | `string` | `String` | Required | — | Allowed values listed in enum. Must match server-selected portal and role. Values: `External`, `Company`. Immutable. | Portal boundary. | Phase 1 requirements and database requirements audit (conversation) |
| `purpose` | `string` | `String` | Required | — | Allowed values listed in enum. Restricted password-change sessions allow only approved credential operations. Values: `Full`, `PasswordChange`. Immutable. | Session capability boundary. | Phase 1 requirements and database requirements audit (conversation) |
| `expiresAt` | `date` | `Date` | Required | `approved session policy` | Idle expiry cannot exceed absolute expiry. | Session deadlines. | Phase 1 requirements and database requirements audit (conversation) |
| `idleExpiresAt` | `date` | `Date` | Required | `approved session policy` | Idle expiry cannot exceed absolute expiry. | Session deadlines. | Phase 1 requirements and database requirements audit (conversation) |
| `revokedAt` | `date` | `Date` | Optional | — | Set on revocation. | Immediate revocation. | Phase 1 requirements and database requirements audit (conversation) |

## `properties`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `publicId` | `string` | `String` | Required | — | Unique stable slug; preserve sourced public IDs. Immutable. | Public listing identity. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `name` | `string` | `String` | Required | — | Bounded verified labels; zone from approved configuration. | Catalogue location and title. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `locality` | `string` | `String` | Required | — | Bounded verified labels; zone from approved configuration. | Catalogue location and title. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `zone` | `string` | `String` | Required | — | Bounded verified labels; zone from approved configuration. | Catalogue location and title. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `landmark` | `string` | `String` | Optional | — | Bounded sourced guidance. | Published location and tier. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `monthlyTier` | `string` | `String` | Optional | — | Bounded sourced guidance. | Published location and tier. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `roomOptions` | `array` | `[String]` | Required | `[]` | Bounded distinct verified values. | Public room labels and facts. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `publishedFacts` | `array` | `[String]` | Required | `[]` | Bounded distinct verified values. | Public room labels and facts. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `publishedStayMonths.min` | `int` | `Schema.Types.Int32` | Conditional | — | Both present if object supplied; positive and ordered. | Published duration guidance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `publishedStayMonths.max` | `int` | `Schema.Types.Int32` | Conditional | — | Both present if object supplied; positive and ordered. | Published duration guidance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `monthlyBand.minPaise` | `long` | `Schema.Types.BigInt` | Conditional | — | Nonnegative integer paise within the approved safe range. Both present if object supplied; ordered. | Published monthly guidance, not quote. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `monthlyBand.maxPaise` | `long` | `Schema.Types.BigInt` | Conditional | — | Nonnegative integer paise within the approved safe range. Both present if object supplied; ordered. | Published monthly guidance, not quote. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `amenityNotes` | `string` | `String` | Optional | — | Bounded; expose only approved public facts. | Property terms and notes. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `houseRules` | `string` | `String` | Optional | — | Bounded; expose only approved public facts. | Property terms and notes. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `policy` | `string` | `String` | Optional | — | Bounded; expose only approved public facts. | Property terms and notes. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `depositTerms` | `string` | `String` | Optional | — | Bounded; expose only approved public facts. | Property terms and notes. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `cancellationTerms` | `string` | `String` | Optional | — | Bounded; expose only approved public facts. | Property terms and notes. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `sourceUrl` | `string` | `String` | Conditional | — | Trusted HTTPS source required on publication. | Catalogue origin. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `retrievedOn` | `string` | `String` | Conditional | — | Strict Gregorian YYYY-MM-DD. Required on publication. | Source retrieval date. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos` | `array` | `[Schema]` | Required | `[]` | Bounded; property-owned distinct asset keys; no binary or base64. | Property gallery. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos[].assetKey` | `string` | `String` | Required | — | Bounded; verified property provenance; HTTPS source. | Asset and provenance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos[].alt` | `string` | `String` | Required | — | Bounded; verified property provenance; HTTPS source. | Asset and provenance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos[].sourceUrl` | `string` | `String` | Required | — | Bounded; verified property provenance; HTTPS source. | Asset and provenance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos[].matchedHeading` | `string` | `String` | Required | — | Bounded; verified property provenance; HTTPS source. | Asset and provenance. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `photos[].verifiedOn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Valid verification date. | Photo verification. | [src/features/explore/data/catalogue.ts](../../src/features/explore/data/catalogue.ts) |
| `provenance` | `array` | `[Schema]` | Required | `[]` | Bounded; one entry per approved field key. | Field-level provenance. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `provenance[].field` | `string` | `String` | Required | — | Allowlisted field and approved HTTPS source. | Fact provenance. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `provenance[].sourceUrl` | `string` | `String` | Required | — | Allowlisted field and approved HTTPS source. | Fact provenance. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `provenance[].checkedOn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Valid verification date. | Review date. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `provenance[].note` | `string` | `String` | Optional | — | Bounded review note. | Fact context. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `state` | `string` | `String` | Required | `Draft` | Allowed values listed in enum. Values: `Draft`, `Review`, `Published`. | Publication state. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `publishedAt` | `date` | `Date` | Conditional | — | Required if published. | Publication instant. | Phase 1 requirements and database requirements audit (conversation) |

## `property_ownerships`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `propertyId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Referenced eligible property. Immutable. | Property scope. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `ownerUserId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Required on Active; Property Owner role; once linked, replace via a new record. | Account scope. | Phase 1 requirements and database requirements audit (conversation) |
| `onboardingAlias` | `string` | `String` | Conditional | — | Required before account link; bounded. | Onboarding label. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `onboardingContact` | `string` | `String` | Optional | — | Minimum approved contact data; remove redundant copies per retention rules. Sensitive. | Pre-link contact. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `onboardingStatus` | `string` | `String` | Required | `New` | Allowed values listed in enum. Ready requires all four checks and grants no access. Values: `New`, `Review`, `Ready`. | Onboarding readiness. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checks.agreement` | `bool` | `Boolean` | Required | `false` | Explicit checklist flags; no documents embedded. | Onboarding checklist. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checks.identity` | `bool` | `Boolean` | Required | `false` | Explicit checklist flags; no documents embedded. | Onboarding checklist. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checks.photos` | `bool` | `Boolean` | Required | `false` | Explicit checklist flags; no documents embedded. | Onboarding checklist. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checks.terms` | `bool` | `Boolean` | Required | `false` | Explicit checklist flags; no documents embedded. | Onboarding checklist. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `accessStatus` | `string` | `String` | Required | `None` | Allowed values listed in enum. Active requires eligible owner, property and explicit grant. Values: `None`, `Active`, `Revoked`. | Authorization state. | Phase 1 requirements and database requirements audit (conversation) |
| `grantedByUserId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Required once granted; authorized actor. Immutable. | Grant attribution. | Phase 1 requirements and database requirements audit (conversation) |
| `grantedAt` | `date` | `Date` | Conditional | — | Required once granted. Immutable. | Grant instant. | Phase 1 requirements and database requirements audit (conversation) |
| `revokedAt` | `date` | `Date` | Conditional | — | Required if revoked. | Revocation instant. | Phase 1 requirements and database requirements audit (conversation) |

## `units`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `propertyId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible property reference. Immutable. | Stock property. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `code` | `string` | `String` | Required | — | Stable unique code within property. Immutable. | Operational identifier. | Phase 1 requirements and database requirements audit (conversation) |
| `name` | `string` | `String` | Required | — | Bounded label; room type matches property. | Unit display. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `roomType` | `string` | `String` | Required | — | Bounded label; room type matches property. | Unit display. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `kind` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Room`, `Bed`. | Stock classification. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `capacity` | `int` | `Schema.Types.Int32` | Required | — | Positive whole number; training cap 50, production cap pending. | Configured stock quantity. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `parentUnitId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Room parent in same property; no cycles or simultaneous sale of overlapping physical stock under proposed initial policy. | Optional room/bed structure. | Phase 1 requirements and database requirements audit (conversation) |
| `sellable` | `bool` | `Boolean` | Required | `true` | Subject to approved stock policy. | Bookable unit flag. | Phase 1 requirements and database requirements audit (conversation) |

## `availability`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `unitId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible sellable unit. Immutable. | Inventory scope. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `day` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Unique with unitId. Immutable. | Inventory date. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `state` | `string` | `String` | Required | `Unknown` | Allowed values listed in enum. Values: `Unknown`, `Confirmed`, `Blocked`. | Inventory certainty. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `capacity` | `int` | `Schema.Types.Int32` | Required | `0` | 0 <= reservedCount <= capacity <= unit capacity; Unknown and Blocked have zero counts; guard writes transactionally. | Confirmed and reserved quantities. | [src/features/admin/domain/availability.ts](../../src/features/admin/domain/availability.ts) |
| `reservedCount` | `int` | `Schema.Types.Int32` | Required | `0` | 0 <= reservedCount <= capacity <= unit capacity; Unknown and Blocked have zero counts; guard writes transactionally. | Confirmed and reserved quantities. | [src/features/admin/domain/availability.ts](../../src/features/admin/domain/availability.ts) |
| `reason` | `string` | `String` | Conditional | — | Required for Blocked; bounded. | Inventory adjustment context. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |

## `enquiries`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `kind` | `string` | `String` | Required | `Stay` | Allowed values listed in enum. Values: `Stay`, `VirtualTour`, `InPersonTour`, `Corporate`, `Relocation`, `Owner`. | Request intent. | [src/features/explore/domain/inventory.ts](../../src/features/explore/domain/inventory.ts) |
| `channel` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Staff`, `WhatsAppManual`, `Web`. | Capture channel. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `campaign` | `string` | `String` | Optional | — | Allowed values listed in enum. Values: `StayRequest`, `Quick`, `Concierge`, `Guild`, `Lifestyle`. | Campaign attribution. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `alias` | `string` | `String` | Required | — | Bounded customer label or issued reference. Sensitive. | Pipeline display. | [src/features/admin/domain/enquiry.ts](../../src/features/admin/domain/enquiry.ts) |
| `dedupeKey` | `string` | `String` | Optional | — | Set only for approved identity/channel and exact tuple; never enforce global uniqueness by name alone. Sensitive. | Qualified duplicate guard. | [src/features/admin/domain/enquiry.ts](../../src/features/admin/domain/enquiry.ts) |
| `customerUserId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Verified session or approved linking; freeze once downstream private records exist except approved correction. | Customer data ownership. | Phase 1 requirements and database requirements audit (conversation) |
| `assigneeId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Eligible active company user. | Staff assignment. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `propertyId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Eligible property when required for qualification. | Requested property. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `stage` | `string` | `String` | Required | `New` | Allowed values listed in enum. Server-enforced transitions. Values: `New`, `Qualified`, `Quote`, `Follow-up`, `Confirmed`, `Checked-in`, `Checked-out`, `Lost`. | Pipeline stage. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `reason` | `string` | `String` | Conditional | — | Required where transition demands reason; bounded. | Transition context. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `contact.name` | `string` | `String` | Optional | — | Bounded name; normalized phone; consent-bound with restricted projection. Sensitive. | Minimal approved contact. | Phase 1 requirements and database requirements audit (conversation) |
| `contact.phoneE164` | `string` | `String` | Optional | — | Bounded name; normalized phone; consent-bound with restricted projection. Sensitive. | Minimal approved contact. | Phase 1 requirements and database requirements audit (conversation) |
| `consent.state` | `string` | `String` | Required | `Unknown` | Allowed values listed in enum. Values: `Unknown`, `Recorded`, `Declined`. | Consent state. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `consent.recordedAt` | `date` | `Date` | Conditional | — | Required on recorded consent. | Consent evidence instant. | Phase 1 requirements and database requirements audit (conversation) |
| `consent.noticeVersion` | `string` | `String` | Conditional | — | Required on recorded consent. | Consent notice evidence. | Phase 1 requirements and database requirements audit (conversation) |
| `preferences.area` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.landmark` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.roomType` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.purpose` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.segment` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.category` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.accommodation` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.arrival` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.scenario` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.notes` | `string` | `String` | Optional | — | Bounded approved text or allowlisted choice; private context redacted. | Customer preferences. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.checkIn` | `string` | `String` | Optional | — | Strict Gregorian YYYY-MM-DD. Ordered date pair when exact; 5–28 nights where applicable. | Stay dates. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.checkOut` | `string` | `String` | Optional | — | Strict Gregorian YYYY-MM-DD. Ordered date pair when exact; 5–28 nights where applicable. | Stay dates. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.nights` | `int` | `Schema.Types.Int32` | Optional | — | Positive bounded integers; persist nights independently only when not derived from date pair. | Requested quantities. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.guests` | `int` | `Schema.Types.Int32` | Optional | — | Positive bounded integers; persist nights independently only when not derived from date pair. | Requested quantities. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.units` | `int` | `Schema.Types.Int32` | Optional | — | Positive bounded integers; persist nights independently only when not derived from date pair. | Requested quantities. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.flexibleDates` | `bool` | `Boolean` | Optional | — | Describe unknown or flexible dates explicitly. | Date flexibility. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `preferences.budget.totalPaise` | `long` | `Schema.Types.BigInt` | Optional | — | Nonnegative integer paise within the approved safe range. Legacy total INR converts to paise; daily amount and band mutually exclusive. | Desired spend, not a quote. | [src/features/stay-request/domain/budget.ts](../../src/features/stay-request/domain/budget.ts) |
| `preferences.budget.dailyPaise` | `long` | `Schema.Types.BigInt` | Optional | — | Nonnegative integer paise within the approved safe range. Legacy total INR converts to paise; daily amount and band mutually exclusive. | Desired spend, not a quote. | [src/features/stay-request/domain/budget.ts](../../src/features/stay-request/domain/budget.ts) |
| `preferences.budget.band` | `string` | `String` | Optional | — | Approved band key. | Daily budget band. | [src/features/stay-request/domain/budget.ts](../../src/features/stay-request/domain/budget.ts) |
| `preferences.budget.basis` | `string` | `String` | Optional | — | Allowed values listed in enum. Values: `per-unit`, `group`. | Daily budget basis. | [src/features/stay-request/domain/budget.ts](../../src/features/stay-request/domain/budget.ts) |
| `preferences.budget.flexible` | `bool` | `Boolean` | Optional | — | Explicit preference. | Budget flexibility. | [src/features/stay-request/domain/budget.ts](../../src/features/stay-request/domain/budget.ts) |
| `preferences.essentials` | `array` | `[String]` | Optional | — | Bounded distinct allowlisted keys; must/nice disjoint. | Amenity preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.amenities.must` | `array` | `[String]` | Optional | — | Bounded distinct allowlisted keys; must/nice disjoint. | Amenity preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.amenities.nice` | `array` | `[String]` | Optional | — | Bounded distinct allowlisted keys; must/nice disjoint. | Amenity preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.deposit.low` | `bool` | `Boolean` | Optional | — | Preference only. | Low-deposit intent. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.deposit.maxPaise` | `long` | `Schema.Types.BigInt` | Optional | — | Nonnegative integer paise within the approved safe range. Enforce approved preference cap. | Preferred deposit ceiling. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.meal` | `string` | `String` | Optional | — | Approved choice registries. | Home preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.kitchen` | `string` | `String` | Optional | — | Approved choice registries. | Home preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `preferences.laundry` | `string` | `String` | Optional | — | Approved choice registries. | Home preferences. | [src/features/stay-request/domain/amenities.ts](../../src/features/stay-request/domain/amenities.ts) |
| `attribution.utmSource` | `string` | `String` | Optional | — | Bounded and sanitized; retention approval required. | Campaign context. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `attribution.utmMedium` | `string` | `String` | Optional | — | Bounded and sanitized; retention approval required. | Campaign context. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `attribution.utmCampaign` | `string` | `String` | Optional | — | Bounded and sanitized; retention approval required. | Campaign context. | [src/features/stay-request/domain/requirement.ts](../../src/features/stay-request/domain/requirement.ts) |
| `intakeKeyDigest` | `string` | `String` | Conditional | — | Both present for public stored intake; same key/different payload conflicts. Immutable. Sensitive. | Idempotent public intake. | Phase 1 requirements and database requirements audit (conversation) |
| `intakePayloadDigest` | `string` | `String` | Conditional | — | Both present for public stored intake; same key/different payload conflicts. Immutable. Sensitive. | Idempotent public intake. | Phase 1 requirements and database requirements audit (conversation) |

## `rate_rules`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `unitId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible unit. Immutable. | Rate scope. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `from` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered effective range; exclusive to and inclusive validUntil. | Rate dates. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `to` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered effective range; exclusive to and inclusive validUntil. | Rate dates. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `validUntil` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered effective range; exclusive to and inclusive validUntil. | Rate dates. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `kind` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Base`, `Weekday`, `Weekend`, `Seasonal`. | Rate rule classification. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `nightlyPaise` | `long` | `Schema.Types.BigInt` | Optional | — | Nonnegative integer paise within the approved safe range. Approved usable rate when relevant. | Nightly amount. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `packages` | `array` | `[Schema]` | Required | `[]` | Bounded distinct package nights; Base only. | Package prices. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `packages[].nights` | `int` | `Schema.Types.Int32` | Required | — | One of 5, 7, 14, 21, 28. | Package length. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `packages[].amountPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `depositPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `maintenancePaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `foodPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `feesPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `maxDiscountPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Validated components; freeze approved revision values. | Price components. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `source` | `string` | `String` | Required | — | Bounded source evidence. | Price provenance. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `approvedBy` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Authorized actor paired with approval time. | Rate approval. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `approvedAt` | `date` | `Date` | Conditional | — | Required when approved. | Approval instant. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `replacesRateRuleId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Same unit predecessor. Immutable. | Rate lineage. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |

## `quotes`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `enquiryId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Match eligible enquiry/property/stock. Immutable. | Offer references. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `unitId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Match eligible enquiry/property/stock. Immutable. | Offer references. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `seriesNumber` | `string` | `String` | Required | `allocated in transaction` | Unique with version. Immutable. | Offer series. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `version` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; subsequent revisions increment within series. Immutable. | Offer version. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `previousQuoteId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Adjacent version in same series on revision. Immutable. | Offer lineage. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `approvedBy` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Authorized actor; paired with approvedAt. | Offer approval. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `approvedAt` | `date` | `Date` | Conditional | — | Set on approval and manual share respectively. | Offer history. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `sharedAt` | `date` | `Date` | Conditional | — | Set on approval and manual share respectively. | Offer history. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `checkIn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered dates, normally 5–28 nights; checkout exclusive. | Offer occupancy range. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checkOut` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered dates, normally 5–28 nights; checkout exclusive. | Offer occupancy range. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `quantity` | `int` | `Schema.Types.Int32` | Required | — | Positive and within stock. | Quoted quantity. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `expiresAt` | `date` | `Date` | Required | — | Validated UTC instant converted from IST input when applicable. | Offer expiry. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `status` | `string` | `String` | Required | `Draft` | Allowed values listed in enum. Values: `Draft`, `Approved`, `Shared`, `Superseded`. | Offer lifecycle. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `snapshot` | `object` | `Schema` | Required | — | Server priced; frozen on approval. Embedded shape `OfferSnapshot`. | OfferSnapshot. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |

## `bookings`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `enquiryId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Consistent eligible refs from approved offer. Immutable. | Reservation references. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `quoteId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Consistent eligible refs from approved offer. Immutable. | Reservation references. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `unitId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Consistent eligible refs from approved offer. Immutable. | Reservation references. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `checkIn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Exclusive checkout; checkout changes only by guarded extension. | Reservation dates. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `checkOut` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Exclusive checkout; checkout changes only by guarded extension. | Reservation dates. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `quantity` | `int` | `Schema.Types.Int32` | Required | — | Positive reserved quantity. Immutable. | Inventory allocation. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `status` | `string` | `String` | Required | `Confirmed` | Allowed values listed in enum. Values: `Confirmed`, `Checked-in`, `Checked-out`, `Cancelled`. | Reservation state. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `reason` | `string` | `String` | Conditional | — | Bounded; required on cancel and extend. | Transition evidence. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |

## `invoices`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `quoteId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible finance offer. Immutable. | Document source. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `bookingId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Matching eligible reservation required for Invoice. Immutable. | Reservation reference. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `kind` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Invoice`, `Pro forma`. Immutable. | Document kind. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `number` | `string` | `String` | Conditional | — | Allocated once on issue, unique. Immutable. | Issued number. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `documentDate` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Due date cannot precede document date. | Document dates. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `dueDate` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Due date cannot precede document date. | Document dates. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `status` | `string` | `String` | Required | `Draft` | Allowed values listed in enum. Values: `Draft`, `Issued`, `Void`. | Document lifecycle. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `issuedAt` | `date` | `Date` | Conditional | — | Set during corresponding transition. | Document history. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `voidedAt` | `date` | `Date` | Conditional | — | Set during corresponding transition. | Document history. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `voidReason` | `string` | `String` | Conditional | — | Required on void; bounded. | Void evidence. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `issuer` | `object` | `Schema` | Required | — | Freeze on issue. Embedded shape `Issuer`. | Historical document data. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `snapshot` | `object` | `Schema` | Required | — | Freeze on issue. Embedded shape `OfferSnapshot`. | Historical document data. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |

## `payments`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `invoiceId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible issued invoice and authorized actor. Immutable. | Ledger ownership and attribution. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `recordedBy` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible issued invoice and authorized actor. Immutable. | Ledger ownership and attribution. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `kind` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Collection`, `Refund`, `Credit`. Immutable. | Ledger movement semantics. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `number` | `string` | `String` | Required | `allocated in transaction` | Unique sequence per approved numbering policy. Immutable. | Movement number. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `businessDate` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. At or before business today. Immutable. | Movement day. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `chargePaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Positive combined amount; Credit has zero deposit; direction derives from kind. Immutable. | Amount allocation. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `depositPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Positive combined amount; Credit has zero deposit; direction derives from kind. Immutable. | Amount allocation. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `method` | `string` | `String` | Conditional | — | Allowed values listed in enum. Required for cash movements. Values: `Cash record`, `Bank record`, `Other record`. Immutable. | Recording method. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `reference` | `string` | `String` | Conditional | — | Reference required for cash movements; referenceKey only when reliably unique. Immutable. Sensitive. | Restricted movement reference. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `referenceKey` | `string` | `String` | Conditional | — | Reference required for cash movements; referenceKey only when reliably unique. Immutable. Sensitive. | Restricted movement reference. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `reason` | `string` | `String` | Conditional | — | Required for refunds and credits; bounded. Immutable. | Adjustment reason. | [src/features/finance/domain/ledger.ts](../../src/features/finance/domain/ledger.ts) |
| `originalPaymentId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Same-invoice collection if required by approved refund policy. Immutable. | Refund source. | Phase 1 requirements and database requirements audit (conversation) |

## `tasks`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `title` | `string` | `String` | Required | — | Bounded nonempty label. | Task title. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `assigneeId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Eligible active staff. | Task owner. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `enquiryId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Valid linked enquiry when used. | Task context. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `dueOn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Valid date. | Queue deadline. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `priority` | `string` | `String` | Required | `Normal` | Allowed values listed in enum. Values: `High`, `Normal`, `Low`. | Task priority. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `status` | `string` | `String` | Required | `Open` | Allowed values listed in enum. Values: `Open`, `Done`. | Task lifecycle. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `reason` | `string` | `String` | Optional | — | Bounded reason. | Task context. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |

## `cohorts`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `archived` | `bool` | `Boolean` | Required | `false` | Server-managed archival; changes audited. | Exclude from active views. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `name` | `string` | `String` | Required | — | Bounded group/employer labels. | Group identity. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `employer` | `string` | `String` | Required | — | Bounded group/employer labels. | Group identity. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `propertyId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Selected refs valid and consistent; approval requires eligible quote. | Group location and offer. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `quoteId` | `objectId` | `Schema.Types.ObjectId` | Optional | — | Selected refs valid and consistent; approval requires eligible quote. | Group location and offer. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `checkIn` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Valid ordered stay dates. | Group stay window. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `checkOut` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Valid ordered stay dates. | Group stay window. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `members` | `int` | `Schema.Types.Int32` | Required | — | Positive integer. | Group size. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `allowancePaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Approved funding amount. | Allowance. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `funding` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Employer`, `Allowance`, `Employee`. | Funding basis. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `approval` | `string` | `String` | Required | `Requested` | Allowed values listed in enum. Values: `Requested`, `Approved`, `Declined`. | Group approval. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |

## `counters`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `series` | `string` | `String` | Required | — | Allowed values listed in enum. Unique approved series. Values: `quote`, `invoice`, `proforma`, `receipt`, `refund`, `credit`. Immutable. | Sequence key. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `value` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative; guarded increment and approved rollover policy. | Last allocated sequence. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |

## `settings`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `updatedAt` | `date` | `Date` | Required | `server clock` | Server managed. | Last mutation. | Phase 1 requirements and database requirements audit (conversation) |
| `revision` | `int` | `Schema.Types.Int32` | Required | `1` | Positive; advance on accepted writes. | Optimistic concurrency. | Phase 1 requirements and database requirements audit (conversation) |
| `key` | `string` | `String` | Required | `operations` | Unique singleton key. Immutable. | Settings identity. | Phase 1 requirements and database requirements audit (conversation) |
| `zones` | `array` | `[String]` | Required | `approved zone list` | Bounded and distinct. | Operational zones. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `hours.open` | `string` | `String` | Required | — | Valid increasing HH:mm in business timezone. | Business hours. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `hours.close` | `string` | `String` | Required | — | Valid increasing HH:mm in business timezone. | Business hours. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `routingPhone` | `string` | `String` | Optional | — | Verified routing, restricted edit. Sensitive. | Operational contact routing. | [src/features/admin/domain/workspace-schema.ts](../../src/features/admin/domain/workspace-schema.ts) |
| `finance.issuer` | `object` | `Schema` | Conditional | — | Required for enabled issuer configuration. Embedded shape `Issuer`. | Current issuer configuration. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `finance.paymentInstruction` | `string` | `String` | Optional | — | Bounded and reviewed; no processor secrets. Sensitive. | Approved instructions. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `finance.paymentVerified` | `bool` | `Boolean` | Conditional | `false` | Explicit verification. | Instruction approval. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |

## `audit_events`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `_id` | `objectId` | `Schema.Types.ObjectId` | Required | `generated ObjectId` | Unique within collection. Immutable. | Record identity. | Phase 1 requirements and database requirements audit (conversation) |
| `createdAt` | `date` | `Date` | Required | `server clock` | Server managed. Immutable. | Creation instant. | Phase 1 requirements and database requirements audit (conversation) |
| `actorUserId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Omitted for approved system or public events. Immutable. | Verified actor. | Phase 1 requirements and database requirements audit (conversation) |
| `action` | `string` | `String` | Required | — | Allowlisted action and generated correlation ID. Immutable. | Audit context. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `requestId` | `string` | `String` | Required | — | Allowlisted action and generated correlation ID. Immutable. | Audit context. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `entityType` | `string` | `String` | Conditional | — | Allowlisted target collection paired with entityId. Immutable. | Polymorphic target. | Phase 1 requirements and database requirements audit (conversation) |
| `entityId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Paired with entityType where a target exists. Immutable. | Affected record. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `outcome` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Succeeded`, `Denied`, `Failed`. Immutable. | Recorded outcome. | Phase 1 requirements and database requirements audit (conversation) |
| `change.fields` | `array` | `[String]` | Optional | — | Bounded allowed keys, no raw private values. Immutable. | Safe change summary. | Phase 1 requirements and database requirements audit (conversation) |
| `change.fromState` | `string` | `String` | Optional | — | Approved safe state or reason codes. Immutable. | Transition summary. | Phase 1 requirements and database requirements audit (conversation) |
| `change.toState` | `string` | `String` | Optional | — | Approved safe state or reason codes. Immutable. | Transition summary. | Phase 1 requirements and database requirements audit (conversation) |
| `change.reasonCode` | `string` | `String` | Optional | — | Approved safe state or reason codes. Immutable. | Transition summary. | Phase 1 requirements and database requirements audit (conversation) |
| `change.previousCheckOut` | `string` | `String` | Optional | — | Strict Gregorian YYYY-MM-DD. Allowed only for extension audit. Immutable. | Extension history. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `change.newCheckOut` | `string` | `String` | Optional | — | Strict Gregorian YYYY-MM-DD. Allowed only for extension audit. Immutable. | Extension history. | [src/features/admin/domain/model.ts](../../src/features/admin/domain/model.ts) |
| `commandKeyDigest` | `string` | `String` | Conditional | — | Required pair for replayable successful staff command. Immutable. Sensitive. | Replay identity and payload check. | Phase 1 requirements and database requirements audit (conversation) |
| `payloadDigest` | `string` | `String` | Conditional | — | Required pair for replayable successful staff command. Immutable. Sensitive. | Replay identity and payload check. | Phase 1 requirements and database requirements audit (conversation) |
| `result.entityId` | `objectId` | `Schema.Types.ObjectId` | Conditional | — | Target included in stable replay acknowledgment. Immutable. | Replay result identity. | Phase 1 requirements and database requirements audit (conversation) |
| `result.revision` | `int` | `Schema.Types.Int32` | Optional | — | Positive if included. Immutable. | Replay revision. | Phase 1 requirements and database requirements audit (conversation) |
| `result.status` | `int` | `Schema.Types.Int32` | Conditional | — | HTTP acknowledgment for replayable successful command. Immutable. | Replay status. | Phase 1 requirements and database requirements audit (conversation) |

## `Issuer`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `entity` | `string` | `String` | Required | — | Bounded legal entity label subject to approved issuer rules. | Issuer display name. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `gstin` | `string` | `String` | Conditional | — | Required as dictated by approved issuer rules; bounded and restricted. Sensitive. | Issuer details. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `address` | `string` | `String` | Conditional | — | Required as dictated by approved issuer rules; bounded and restricted. Sensitive. | Issuer details. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `verified` | `bool` | `Boolean` | Required | `false` | Explicit authorized verification. | Issuer verification. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |

## `OfferSnapshot`

| Field | BSON | Mongoose | Presence | Default | Validation | Purpose | Source |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `alias` | `string` | `String` | Required | — | Bounded historical display values. | Historical guest and property context. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `propertyPublicId` | `string` | `String` | Required | — | Bounded historical display values. | Historical guest and property context. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `propertyName` | `string` | `String` | Required | — | Bounded historical display values. | Historical guest and property context. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `zone` | `string` | `String` | Required | — | Bounded historical display values. | Historical guest and property context. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `roomLabel` | `string` | `String` | Required | — | Bounded historical display values. | Historical guest and property context. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `guests` | `int` | `Schema.Types.Int32` | Required | — | Positive whole number. | Quoted guest count. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `basis` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Nightly`, `Package`, `Custom`. | Pricing basis. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `appliedRates` | `array` | `[Schema]` | Required | `[]` | Bounded segments covering the offer as applicable; empty only in eligible drafts. | Historical applied pricing. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `appliedRates[].rateRuleId` | `objectId` | `Schema.Types.ObjectId` | Required | — | Historical source rule reference. | Applied rule lineage. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `appliedRates[].from` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered inclusive start and exclusive end. | Covered segment. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `appliedRates[].to` | `string` | `String` | Required | — | Strict Gregorian YYYY-MM-DD. Ordered inclusive start and exclusive end. | Covered segment. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `appliedRates[].kind` | `string` | `String` | Required | — | Allowed values listed in enum. Values: `Base`, `Weekday`, `Weekend`, `Seasonal`. | Historical rate classification. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `appliedRates[].amountPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server resolved. | Historical rate amount. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `appliedRates[].packageNights` | `int` | `Schema.Types.Int32` | Optional | — | One of 5, 7, 14, 21, 28 when package applies. | Package duration. | [src/features/finance/domain/pricing.ts](../../src/features/finance/domain/pricing.ts) |
| `appliedRates[].source` | `string` | `String` | Required | — | Bounded source note. | Price provenance. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines` | `array` | `[Schema]` | Required | `[]` | Bounded; empty only while draft and eligible. | Itemized priced charges. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].lineId` | `string` | `String` | Required | — | Bounded; line ID unique within document. | Line identity and display. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].label` | `string` | `String` | Required | — | Bounded; line ID unique within document. | Line identity and display. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].quantity` | `int` | `Schema.Types.Int32` | Required | — | Positive whole number. | Line quantity. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].unitPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Validated amount. | Unit price. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].taxBps` | `int` | `Schema.Types.Int32` | Required | `0` | 0 through 10000; no implicit tax. | Tax basis points. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `lines[].taxInclusive` | `bool` | `Boolean` | Required | `false` | Explicit tax basis. | Inclusive tax marker. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `discountPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Separate amounts; discount excludes deposit and token cannot exceed total. | Offer inputs. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `depositPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Separate amounts; discount excludes deposit and token cannot exceed total. | Offer inputs. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `tokenPaise` | `long` | `Schema.Types.BigInt` | Required | `0` | Nonnegative integer paise within the approved safe range. Separate amounts; discount excludes deposit and token cannot exceed total. | Offer inputs. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `netPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server computed with approved rounding; balance is as priced. | Frozen arithmetic. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `taxPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server computed with approved rounding; balance is as priced. | Frozen arithmetic. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `chargesPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server computed with approved rounding; balance is as priced. | Frozen arithmetic. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `totalPaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server computed with approved rounding; balance is as priced. | Frozen arithmetic. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `balancePaise` | `long` | `Schema.Types.BigInt` | Required | — | Nonnegative integer paise within the approved safe range. Server computed with approved rounding; balance is as priced. | Frozen arithmetic. | [src/features/finance/domain/money.ts](../../src/features/finance/domain/money.ts) |
| `terms` | `string` | `String` | Required | — | Bounded written condition. | Applicable offer terms. | [src/features/finance/domain/finance-schema.ts](../../src/features/finance/domain/finance-schema.ts) |
| `cancellationTerms` | `string` | `String` | Conditional | — | Bounded; custom reason for Custom; payment text only after verification; preserve applicable terms. | Written terms and approval evidence. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `extensionTerms` | `string` | `String` | Conditional | — | Bounded; custom reason for Custom; payment text only after verification; preserve applicable terms. | Written terms and approval evidence. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `paymentInstruction` | `string` | `String` | Conditional | — | Bounded; custom reason for Custom; payment text only after verification; preserve applicable terms. | Written terms and approval evidence. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `customReason` | `string` | `String` | Conditional | — | Bounded; custom reason for Custom; payment text only after verification; preserve applicable terms. | Written terms and approval evidence. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
| `customApproved` | `bool` | `Boolean` | Required | `false` | Explicit authorized custom approval. | Custom pricing decision. | [src/features/finance/domain/finance-model.ts](../../src/features/finance/domain/finance-model.ts) |
