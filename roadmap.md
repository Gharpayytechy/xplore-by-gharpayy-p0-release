# Original-design real catalogue upgrade
- [x] Source official listings, matching photographs, monthly PG bands, contact links and retrieval date
- [x] Replace fictional inventory and consumer copy; preserve original visual identity and commit before polish
- [x] Replace fake booking, HR approvals and owner submissions with unsent local plans and explicit official contact
- [x] Preserve all persona routes, search, saved, 8-night minimum and proposed 14-night sponsorship planning
- [x] Verify rules, complete request flow, screenshots at 360/390 and desktop, and current build
- [x] Apply only necessary mobile craftsmanship fixes and commit

# Remix rule-drift repair (this pass)
- [x] Restore the 8-night planning minimum (the remix had slipped to 5) and derive all duration copy from it
- [x] Make the proposed 14-night relocation programme actually hold its own minimum
- [x] Add locality discovery rows so journeys in localities with no listed property stop dead-ending
- [x] Point the enquiry handoff at api.whatsapp.com/send with the official number as its own parameter
- [x] Label every saved plan "Request not sent" and migrate plans already stored under the old label
- [x] Correct one test that asserted a per-property monthly band the official source never publishes
- [x] Re-verify: 23 tests pass, build OK, live checks at 1280 and 360

Verified this pass: 23 tests pass and the build is clean. Live in the browser: a 5-night request is refused with "Extended stays start at 8 nights. Add 3 more nights."; an 8-night request is accepted; a 10-night request inside the relocation programme is refused at 14; the four journeys that used to recommend nothing (family visit, founder, between homes, caregiver) now each show three recommendations; a saved plan reads back in My trips as "Request not sent"; the enquiry link opens api.whatsapp.com/send with the official number intact; no sideways overflow at 360 on home, search, a journey, a locality page or trips.

Constraints: this remix only; no original-project edits, publication, payments or paid integrations. Monthly PG bands are guidance, never nightly or exact stay quotes. Public pages advertise 1–12 months; shorter requests require confirmation. Publication is held until the user confirms.
