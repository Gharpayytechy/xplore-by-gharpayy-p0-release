import { inventory } from "./catalogue-fixtures";
import {
  getPersona,
  personaSearch,
  personas,
  personaStays,
} from "@/features/explore/data/personas";
import { filterStays, minimumNightsFor, searchDefaults } from "@/features/explore/domain/inventory";
import { defaultRelocationSearch, initialReviewStatus } from "@/features/explore/pages/relocation";
import { nights } from "@/lib/stay-dates";
import { describe, expect, it } from "vitest";
describe("preserved persona journeys", () => {
  it("keeps twelve distinct journeys", () => {
    expect(personas).toHaveLength(12);
    expect(new Set(personas.map((p) => p.slug)).size).toBe(12);
  });
  it("recommends only existing public properties or locality discovery", () => {
    for (const p of personas) {
      const matches = personaStays(p, inventory);
      expect(matches.length).toBeGreaterThan(0);
      expect(matches.every((match) => inventory.some((stay) => stay.id === match.id))).toBe(true);
    }
  });
  it("preserves internship duration, purpose and requested essentials with genuine catalogue results", () => {
    const p = getPersona("internship");
    if (!p) throw new Error("Missing internship");
    const s = personaSearch(p, "2027-02-01");
    expect(s.purpose).toBe("internship");
    expect(s.q).toBe("Bellandur");
    expect(s.amenities).toBe("WiFi,Workspace");
    expect(s.to).toBe("2027-03-01");
    expect(filterStays(s, inventory).map((s) => s.id)).toContain("bellavent-coed");
  });
});
describe("proposed relocation programme", () => {
  it("keeps all requests at five nights, with relocation defaulting to fourteen", () => {
    expect(minimumNightsFor(searchDefaults)).toBe(5);
    expect(minimumNightsFor({ programme: "first-14-days" })).toBe(5);
  });
  it("starts with fourteen proposed nights near an office landmark", () => {
    const s = defaultRelocationSearch();
    expect(nights(s.from, s.to)).toBe(14);
    expect(s.programme).toBe("first-14-days");
    expect(s.purpose).toBe("relocating-employee");
    expect(s.q).toBe("RMZ Ecoworld");
  });
  it("never automatically submits or approves any funding pathway", () => {
    expect(initialReviewStatus("employer")).toBe("Request not sent");
    expect(initialReviewStatus("allowance")).toBe("Request not sent");
    expect(initialReviewStatus("employee")).toBe("Request not sent");
  });
});
