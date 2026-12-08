import { requestPurposes } from "@/features/stay-request/data/request-purposes";
import {
  blankRequirement,
  buildRequirementUrl,
  optionalRequirementErrors,
  requirementErrors,
} from "@/features/stay-request/domain/requirement";
import {
  allIntents,
  buildChatUrl,
  buildIntentTemplate,
  messageUrl,
  stayHereVariants,
} from "@/features/stay-request/domain/variants";
import { describe, expect, it } from "vitest";

const TODAY = "2026-12-05";
const dec = (u: string) => {
  expect(u.startsWith("https://wa.me/918307396042?text=")).toBe(true);
  return decodeURIComponent(u.split("?text=")[1] ?? "");
};

describe("stay-here variants", () => {
  it("has four distinct variants", () => {
    expect(stayHereVariants.map((v) => v.path)).toEqual([
      "/stay-here/quick",
      "/stay-here/concierge",
      "/stay-here/lifestyle",
      "/stay-here/guild",
    ]);
    expect(new Set(stayHereVariants.map((v) => v.title)).size).toBe(4);
  });
  it.each(stayHereVariants.map((v) => v.id))(
    "skip chat for %s needs no fields and carries the variant",
    (id) => {
      const t = dec(buildChatUrl(id));
      expect(t).toContain(`Channel: xplore stay-here · ${id}`);
      expect(t).not.toMatch(/Area|Guests|Nights/);
    },
  );
  it("skip chat keeps whitelisted UTM only", () => {
    const t = dec(buildChatUrl("quick", { utm_source: "meta" }));
    expect(t).toContain("utm_source: meta");
  });
  it("every intent maps to a known purpose or preset and builds a template with blank placeholders", () => {
    for (const i of allIntents) {
      if (i.purpose) expect(requestPurposes.some((p) => p.slug === i.purpose)).toBe(true);
      else expect(i.preset).toBeTruthy();
      const t = buildIntentTemplate(i, "guild");
      expect(t).toContain(i.label);
      expect(t).toContain("[your area");
      expect(t).toContain("Channel: xplore stay-here · guild");
    }
  });
  it("low-deposit and stay presets fill only their own line", () => {
    const ld = buildIntentTemplate(
      allIntents.find((i) => i.id === "low-deposit")!,
      "guild",
    );
    expect(ld).toContain("Deposit: Low-deposit options preferred");
    expect(
      buildIntentTemplate(
        allIntents.find((i) => i.id === "girls")!,
        "guild",
      ),
    ).toContain("Stay type: Girls / women-only");
  });
  it("edited template is encoded exactly once", () => {
    const u = messageUrl("Hi & 100% [x]");
    expect(u).toContain("Hi%20%26%20100%25%20%5Bx%5D");
    expect(dec(u)).toBe("Hi & 100% [x]");
  });
  it("optional errors allow blanks but still reject 4 and 29 nights", () => {
    expect(optionalRequirementErrors(blankRequirement(), TODAY)).toEqual({});
    expect(Object.keys(requirementErrors(blankRequirement(), TODAY)).length).toBeGreaterThan(0);
    for (const n of [4, 29, 7.5])
      expect(
        optionalRequirementErrors({ ...blankRequirement(), nights: n }, TODAY)["nights"],
      ).toBeTruthy();
    for (const n of [5, 28])
      expect(
        optionalRequirementErrors({ ...blankRequirement(), nights: n }, TODAY)["nights"],
      ).toBeUndefined();
    expect(
      optionalRequirementErrors({ ...blankRequirement(), from: "2026-12-01" }, TODAY)["from"],
    ).toBeTruthy();
    expect(
      optionalRequirementErrors(
        { ...blankRequirement(), budget: { band: "custom", basis: "", custom: "", total: "" } },
        TODAY,
      )["budget"],
    ).toBeTruthy();
  });
  it("structured message omits blanks and labels the variant", () => {
    const t = dec(
      buildRequirementUrl(
        {
          ...blankRequirement(),
          nights: 28,
          budget: { band: "800-1000", basis: "group", custom: "", total: "" },
        },
        "",
        {},
        "quick",
      ),
    );
    expect(t).toContain("Duration: 28 nights (1 month)");
    expect(t).toContain("Daily budget: ₹800–₹1,000 total for the whole group, per night");
    expect(t).toContain("Channel: xplore stay-here · quick");
    expect(t).not.toMatch(/Area:|Purpose:|Arrival:/);
    expect(dec(buildRequirementUrl({ ...blankRequirement(), area: "X" }, "", {}))).toContain(
      "Channel: xplore stay-request page",
    );
  });
});
