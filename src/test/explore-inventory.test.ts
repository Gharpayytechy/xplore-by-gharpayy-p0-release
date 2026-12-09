import { inventory } from "./catalogue-fixtures";
import { officialBookingUrl } from "@/config/public-handoffs";
import {
  availabilityFor,
  contactLink,
  createDraft,
  filterStays,
  localityGuide,
  monthlyPgBands,
  quoteFor,
  searchDefaults,
  validateSearch,
} from "@/features/explore/domain/inventory";
import { dateError, nights, stayConfig } from "@/lib/stay-dates";
import { describe, expect, it } from "vitest";
const TODAY = "2026-12-04";
function firstStay() {
  const stay = inventory[0];
  if (!stay) throw new Error("Catalogue is empty");
  return stay;
}
describe("request duration rules", () => {
  it("keeps the five-night minimum", () => {
    expect(stayConfig.minimumNights).toBe(5);
    expect(dateError("2027-01-05", "2027-01-09", 5, TODAY)).toBe(
      "Extended stays start at 5 nights. Add 1 more nights.",
    );
    expect(dateError("2027-01-05", "2027-01-10", 5, TODAY)).toBe("");
  });
  it("requires valid future dates in chronological order", () => {
    expect(dateError("2026-12-01", "2026-12-20", 8, TODAY)).toBe("Check-in cannot be in the past.");
    expect(dateError("2027-01-05", "", 8, TODAY)).toBe("Choose both check-in and check-out dates.");
    expect(dateError("2027-13-45", "2027-01-13", 8, TODAY)).toBe("Enter valid dates.");
    expect(dateError("2027-01-13", "2027-01-05", 8, TODAY)).toBe(
      "Check-out must be after check-in.",
    );
    expect(nights("2027-01-05", "2027-01-13")).toBe(8);
  });
});
describe("sourced catalogue truthfulness", () => {
  it("preserves the four published monthly PG bands without nightly conversion", () => {
    expect(monthlyPgBands).toEqual([
      { name: "BASIC", min: 7000, max: 11000 },
      { name: "CLASSICS", min: 12000, max: 17000 },
      { name: "PRIVE", min: 17000, max: 26000 },
      { name: "LUXE MAX", min: 25000, max: 45000 },
    ]);
  });
  it("never creates an exact quote or confirmed availability", () => {
    expect(quoteFor(firstStay(), 14)).toEqual({ total: null, deposit: null, status: "on-request" });
    expect(availabilityFor(firstStay())).toBe("on-request");
  });
  it("records source, retrieval date and published one-to-twelve-month duration for real properties", () => {
    const properties = inventory.filter((s) => s.kind === "property");
    expect(properties).toHaveLength(12);
    expect(
      properties.every(
        (s) => s.sourceUrl.includes("gharpayy.com/") && s.retrievedAt === "2026-12-05",
      ),
    ).toBe(true);
    expect(
      properties.every((s) => s.publishedStayMonths?.[0] === 1 && s.publishedStayMonths[1] === 12),
    ).toBe(true);
    expect(
      properties.every((s) => s.monthlyBand?.[0] === 12000 && s.monthlyBand[1] === 17000),
    ).toBe(true);
  });
  it("keeps every photo tied to its official property heading", () => {
    const s = firstStay();
    expect(s.name).toBe("Bellavent Coed");
    expect(s.images).toHaveLength(3);
    expect(
      s.images.every(
        (i) =>
          i.sourceUrl?.includes("/bellaventcoed/") &&
          i.matchedHeading?.startsWith("BELLAVENT COED") &&
          i.verifiedAt === "2026-12-04",
      ),
    ).toBe(true);
  });
  it("uses no-photo locality discovery rather than borrowed property images", () => {
    const s = inventory.find((s) => s.locality === "Manyata");
    expect(s?.kind).toBe("locality");
    expect(s?.images).toEqual([]);
    expect(localityGuide.map((l) => l.name)).toEqual([
      "Koramangala",
      "Bellandur",
      "Mahadevapura",
      "Manyata",
      "Whitefield",
      "Vasanth Nagar",
      "Nagawara",
      "Marathahalli",
      "Brookfield",
      "YPR",
      "Electronic City",
    ]);
    expect(filterStays(searchDefaults, inventory).every((s) => s.kind === "property")).toBe(true);
    expect(filterStays({ ...searchDefaults, q: "Manyata" }, inventory)).toEqual([]);
  });
});
describe("search and unsent plans", () => {
  it("filters locality while treating guest count and amenities as unconfirmed requests", () => {
    const results = filterStays(
      {
        ...searchDefaults,
        q: "Bellandur",
        guests: 6,
        amenities: "Kitchen,WiFi",
      },
      inventory,
    );
    expect(results).toHaveLength(6);
    expect(results.every((s) => s.locality === "Bellandur")).toBe(true);
  });
  it("rejects dates below the planning minimum", () => {
    expect(
      filterStays({ ...searchDefaults, from: "2027-01-05", to: "2027-01-08" }, inventory),
    ).toEqual([]);
  });
  it("retains valid route preferences and safe defaults", () => {
    expect(validateSearch({ guests: "abc", max: "nope" })).toEqual(searchDefaults);
    expect(validateSearch({ q: "Whitefield", guests: "3" }).guests).toBe(3);
  });
  it("creates only an unsent local plan", () => {
    const d = createDraft(
      firstStay().id,
      { ...searchDefaults, from: "2027-01-05", to: "2027-01-19" },
      "Stay request",
      "Employer sponsored",
    );
    expect(d.status).toBe("Request not sent");
    expect(d.funding).toBe("Employer sponsored");
  });
  it("uses official customer-initiated contact destinations", () => {
    const link = new URL(contactLink(firstStay(), searchDefaults));
    expect(link.origin + link.pathname).toBe("https://wa.me/918307396042");
    expect(link.searchParams.get("text")).toContain("Bellavent Coed");
    expect(officialBookingUrl).toBe("https://cal.com/gharpayy.com/stay");
  });
});
