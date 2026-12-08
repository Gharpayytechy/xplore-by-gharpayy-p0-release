# Guild request wizard — QA (2026-12-05)

Editor preview only. Nothing was published, the live site is unchanged, and no WhatsApp message was sent: all wa.me requests were intercepted.

## Reference limits
The founder's Guild screenshots were not available in this workspace: no uploads folder or attachment was present. The modal follows the written description instead: blurred, navy-tinted backdrop; centred white rounded modal (max 900px); "STEP X OF Y" letter-spaced kicker; heavy navy title; subtitle; pale-blue guidance panel; two-column cream cards with icon, title, helper and arrow; rounded 48px inputs; internal scroll; Back/Continue footer; cream summary cards; full-width green WhatsApp CTA. This is **not a verified pixel match**; it should be compared against the screenshots.

## What changed
- `src/features/stay-request/wizard-scenarios.ts`: typed registry of 35 scenarios.
  - 13 purposes and 22 availability or stay intents, each with its own title, helper and icon.
  - Conditional fields: interview office, campus, workplace, group rooms, family count. They map onto existing fields only.
  - Today/tomorrow use IST dates, and their helpers say availability isn't guaranteed. "Budget stay" presets no band.
- `src/features/stay-request/request-wizard.tsx`: `XploreRequestWizard`, `RequestWizardButton` and `ScenarioCard`.
  - Built on the Radix dialog: focus trap, Escape, close button.
  - Steps: Scenario (generic only) → Where & when → Stay → Review. Back keeps answers, step changes scroll to the top and focus the title, and Continue validates only the current step.
  - Review: "YOUR STAY REQUIREMENT" cards with Edit, plus next-steps copy (the team confirms property, price, deposit and availability).
  - Final action: green "SEND MY REQUIREMENT ON WHATSAPP" link, the only outbound step. "Skip all & chat" sits in the footer.
- Shared logic reused: `optionalRequirementErrors`, `buildRequirementUrl` (new optional `Name` and `Scenario` lines, omitted when blank), `BudgetFields`, amenities, the UTM allow-list and `buildChatUrl`.
- Optional name is included only in the user-initiated message. No phone number is asked for.
- Budget basis reuses the existing per room/bed vs whole-group semantics.
- On mobile (<640px) the wizard is a full-height sheet with a safe-area footer.
- `/stay-here/guild`: cards now open the wizard preselected. The per-card "Chat now" links and the raw message textarea were removed. "Start my request" opens the generic 4-step flow, and the header button "Skip & chat directly" is the only direct shortcut.
- Triggers added (none in the listing-specific request panel):
  - `/stay-request` hero, `/stay-here/quick` and `/stay-here/lifestyle`
  - `/explore/search` no-fit state, pre-filling area only when it is a known locality
  - persona pages `/journeys/<slug>`, preselected via `personaScenario`
  - `/relocate` (new-job, 14 nights) and `/companies` (group)

## Results
- `npx vitest run --maxWorkers=2`: 13 files, **344 passed, 0 failed**. New `src/test/request-wizard.test.ts` (8 tests) covers:
  - unique registry entries and known purposes; every persona mapped; icons exist
  - 4 vs 3 steps; IST today/tomorrow (checked with a fixed instant at 01:30 IST)
  - presets: 28 = month, 14, flexible, low deposit, no invented band
  - 4 and 29 nights rejected; name, scenario, group basis and UTM in the message; blanks omitted
- Platform build log: `build OK`. A typecheck error and two missing icon names were found and fixed.
- Playwright (Nix Chromium) at 360, 390 and 1440, with 0 page errors:
  - All 35 Guild cards open the wizard at "Step 1 of 3" showing their own title. No modal overflow, Escape closes, URL unchanged, 0 outbound requests.
  - "Start my request" shows Step 1 of 4. Picking a scenario moves to step 2; 4 and 29 nights keep the step with an alert; Back keeps 28; Edit on review jumps back.
  - The decoded final message, sent to `wa.me/918307396042`, contained scenario, Manyata, 28 nights (1 month), Co-living, whole-group budget, Wi-Fi must-have, low deposit, `stay-here · guild` and `utm_source`. It had no Arrival line (flexible dates) and no Name line.
  - "Skip & chat directly" opens a greeting with no fields.
  - All 7 surface triggers open the modal with no navigation and no horizontal overflow.

## Remaining issues
- No screenshot comparison was possible (see Reference limits).
- The earlier `CAMPAIGN_VARIANTS_QA.md` Guild checks (per-card chat, textarea composer) describe the superseded design.
- The variant shared header has no separate "Skip" inside the step-1 scenario grid other than the footer link.
- WhatsApp delivery cannot be verified; the funnel marker is local only.
