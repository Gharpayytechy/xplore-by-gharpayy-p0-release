# Ads landing release — /stay-request (editor preview only, NOT published)

Preview: https://id-preview--a089512d-1ddf-43cd-a0a2-5bea92218334.lovable.app/stay-request
Example ad link: …/stay-request?utm_source=meta&utm_medium=paid_social&utm_campaign=launch
No-fit CTA: …/explore/search?q=Bellandur&from=2027-01-05&to=2027-01-04 → "Tell us your requirements" → /stay-request?area=Bellandur

The published site (https://bengaluru-stay-scout.lovable.app) was not updated. No publish action was taken.

## What shipped
- `/stay-request`: minimal header (logo, How it works, Privacy), outside the Explore shell. No property names, cards, photos, prices, availability, testimonials or inventory grid.
- Compact form at top: area/landmark incl. "Other / not sure", arrival or "My dates are flexible", 5–28 nights (presets 5/7/14/21/28, 1 month = 28, checkout derived), guests, purpose (12 personas + 10 extra purposes + Something else), stay category (women-only / men-only / co-living / open) separate from accommodation type (Private room … Serviced apartment), daily budget band or flexible/custom with basis selector. Optional details collapsed (segment, rooms/beds, total budget, essentials, arrival time, landmark, notes with sensitive-data warning).
- "Send on WhatsApp" opens `https://wa.me/918307396042?text=` + encodeURIComponent(message) only on click, only when valid; otherwise focuses the first error. "Copy my request instead" alternative. No thank-you or "lead captured" claim.
- Local-only funnel markers in sessionStorage (`form_start`, `form_valid`, `whatsapp_click`). Nothing is sent to any server/CRM.
- UTM whitelist: utm_source/medium/campaign only, safe characters, max 60. Page URL never receives form data.
- Shared budget model `src/features/explore/budget.ts`: bands lower-inclusive/upper-exclusive, final band "Above ₹1,200" open-ended; custom ₹100–₹50,000 whole; basis per room/bed vs whole group; estimate = daily × nights (per-unit × explicit units only, otherwise labelled per room/bed). Preference only, never a quote or filter.
- Integration: search URL fields `band/basis/daily/accommodation/segment` (legacy `budget` total unchanged), filter drawer, stay detail request panel, saved trips, local profile (optional daily band), shared WhatsApp builder lines (Daily budget, Segment, Stay category, Room preference — omitted when blank), admin enquiry capture/parser (defaults keep v2 records valid), quick-quote shows preference as "not a rate".

## Commands and results (2026-12-05)
- `npx vitest run --maxWorkers=2` → 9 files, **315 passed, 0 failed** (new `src/test/stay-request.test.ts`).
- `npx tsc --noEmit -p .` → no errors. Platform build log → `build OK`.
- Playwright (system Chromium) at 360/390/1440 on `/stay-request`: no horizontal or in-form overflow; no property names in page text; form top at 343px/317px/119px (above fold); empty send blocked with 5 alerts and focus on Area; valid send opened intercepted wa.me (1 request, fulfilled 204 — no message sent); payload contained UTM source/medium, dropped `gclid`; sticky "Find my stay" ≥48px and scrolls to form; 0 page errors; all 3 markers recorded locally.
- Route smoke (curl): 18 customer/admin routes 200 (search/stay/booking 307 = existing search normalisation).

## Known gaps
- Funnel markers are not analytics; real ad attribution needs a consented analytics setup.
- WhatsApp delivery cannot be verified; the user must press send.
- Admin remains local training only; production blockers in ADMIN_RELEASE.md unchanged.
