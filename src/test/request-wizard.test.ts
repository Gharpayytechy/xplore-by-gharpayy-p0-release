import { describe, expect, it } from "vitest";
import {
  applyScenario,
  istToday,
  personaScenario,
  scenarios,
  scenarioById,
} from "@/features/stay-request/wizard-scenarios";
import { stepsFor } from "@/features/stay-request/request-wizard";
import {
  blankRequirement,
  buildRequirementUrl,
  optionalRequirementErrors,
} from "@/features/stay-request/requirement";
import { requestPurposes } from "@/features/stay-request/landing";
import { personas } from "@/features/explore/personas";
import { icons } from "lucide-react";
import { allAmenities } from "@/features/explore/amenities";

const dec = (u: string) => {
  expect(u.startsWith("https://wa.me/918307396042?text=")).toBe(true);
  return decodeURIComponent(u.split("?text=")[1] ?? "");
};
describe("wizard scenario registry", () => {
  it("has unique ids, titles and helpers; purposes map to known slugs", () => {
    expect(new Set(scenarios.map((s) => s.id)).size).toBe(scenarios.length);
    expect(new Set(scenarios.map((s) => s.title)).size).toBe(scenarios.length);
    for (const s of scenarios) {
      expect(s.helper.length).toBeGreaterThan(5);
      if (s.purpose) expect(requestPurposes.some((p) => p.slug === s.purpose)).toBe(true);
    }
    expect(scenarios.filter((s) => s.group === "purpose")).toHaveLength(13);
  });
  it("every scenario and amenity icon exists in the lucide icon map", () => {
    for (const n of [...scenarios.map((s) => s.icon), ...allAmenities.map((a) => a.icon)])
      expect(icons[n as keyof typeof icons], n).toBeTruthy();
  });
  it("every persona maps to a scenario", () => {
    for (const p of personas) expect(scenarioById(personaScenario[p.slug])).toBeTruthy();
  });
  it("generic flow has 4 steps, preselected has 3", () => {
    expect(stepsFor()).toEqual(["scenario", "basics", "stay", "review"]);
    expect(stepsFor("internship")).toEqual(["basics", "stay", "review"]);
  });
  it("today/tomorrow use IST dates", () => {
    const now = new Date("2026-12-05T20:00:00Z"); // 01:30 IST on 6 Dec
    expect(istToday(now)).toBe("2026-12-06");
    expect(applyScenario(blankRequirement(), scenarioById("today"), now).from).toBe("2026-12-06");
    expect(applyScenario(blankRequirement(), scenarioById("tomorrow"), now).from).toBe(
      "2026-12-07",
    );
  });
  it("presets: month = 28, relocation 14, flexible, low deposit; budget stay invents no band", () => {
    expect(applyScenario(blankRequirement(), scenarioById("month")).nights).toBe(28);
    expect(applyScenario(blankRequirement(), scenarioById("fortnight")).nights).toBe(14);
    expect(applyScenario(blankRequirement(), scenarioById("flexible")).flexibleDates).toBe(true);
    expect(applyScenario(blankRequirement(), scenarioById("low-deposit")).lowDeposit).toBe(true);
    expect(applyScenario(blankRequirement(), scenarioById("budget")).budget.band).toBe("");
  });
  it("rejects 4 and 29 nights in the wizard rules", () => {
    for (const n of [4, 29])
      expect(
        optionalRequirementErrors({ ...blankRequirement(), nights: n })["nights"],
      ).toBeTruthy();
  });
  it("message carries scenario, optional name, basis and omits blanks", () => {
    const r = {
      ...applyScenario(blankRequirement(), scenarioById("interview")),
      name: "Asha",
      budget: { band: "1000-1200", basis: "group", custom: "", total: "" },
    };
    const t = dec(
      buildRequirementUrl(r, "Job interview / job search", { utm_source: "meta" }, "guild"),
    );
    expect(t).toContain("Name: Asha");
    expect(t).toContain("Scenario: Interview / job search");
    expect(t).toContain("Duration: 7 nights");
    expect(t).toContain("whole group");
    expect(t).toContain("Channel: xplore stay-here · guild");
    expect(t).toContain("utm_source: meta");
    expect(t).not.toMatch(/Area:|Arrival:|Deposit preference/);
    expect(dec(buildRequirementUrl(blankRequirement(), "", {}, "guild"))).not.toContain("Name:");
  });
});
