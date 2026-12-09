import { describe, expect, it } from "vitest";
import {
  type PaymentForm,
  eligibleQuote,
  inr,
  istToUtc,
  offerTotals,
  packageError,
  parsePaise,
  paymentPayload,
  quoteStatus,
  utcToIst,
  validDay,
} from "@/features/admin/live/commercial";
import {
  type Editor,
  buildQuoteSnapshot,
  cohortPayload,
  extensionCandidates,
  issuerPayload,
  matchingBookings,
  ratePayload,
  reportQuery,
  settingsPayload,
} from "@/features/admin/live/forms";

const line = (unitPaise: string, taxBps: number, taxInclusive = false, quantity = 1) => ({
  lineId: `l-${unitPaise}`,
  label: "Line",
  quantity,
  unitPaise,
  taxBps,
  taxInclusive,
});

describe("offer arithmetic preview (mirrors server reconciliation)", () => {
  it("allocates discount proportionally, rounds tax half-up and extracts inclusive tax", () => {
    // Hand-computed: shares 2000/1000; tax 960 + 610 (inclusive 18%); deposit and token.
    const t = offerTotals([line("10000", 1200), line("5000", 1800, true)], 3000n, 1000n, 500n);
    expect(t).toEqual({ net: 11390n, tax: 1570n, charges: 12960n, total: 13960n, balance: 13460n });
  });
  it("rejects invalid offers instead of guessing", () => {
    expect(offerTotals([], 0n, 0n, 0n)).toHaveProperty("error");
    expect(offerTotals([line("100", 0)], 101n, 0n, 0n)).toHaveProperty("error");
    expect(offerTotals([line("100", 0)], 0n, 0n, 101n)).toHaveProperty("error");
    expect(offerTotals([line("1.5", 0)], 0n, 0n, 0n)).toHaveProperty("error");
    expect(offerTotals([line("100", 10001)], 0n, 0n, 0n)).toHaveProperty("error");
  });
  it("keeps integer paise beyond the float-safe range", () => {
    const t = offerTotals([line("90071992547409930", 0)], 0n, 0n, 0n);
    expect("error" in t ? t : t.total).toBe(90071992547409930n);
  });
});

describe("money and date helpers", () => {
  it("parses whole paise only", () => {
    expect(parsePaise("1200")).toBe(1200n);
    expect(parsePaise(" 0 ")).toBe(0n);
    for (const bad of ["", "-1", "1.5", "1e3", "abc"]) expect(parsePaise(bad)).toBeNull();
  });
  it("formats INR exactly with Indian grouping", () => {
    expect(inr("12345678")).toBe("₹1,23,456.78");
    expect(inr(5)).toBe("₹0.05");
    expect(inr(undefined)).toBe("₹0.00");
  });
  it("converts IST datetime-local input to UTC and back", () => {
    expect(istToUtc("2026-12-10T18:00")).toBe("2026-12-10T12:30:00.000Z");
    expect(utcToIst("2026-12-10T12:30:00.000Z")).toBe("2026-12-10T18:00");
    expect(istToUtc("2026-12-10")).toBe("");
  });
  it("validates strict Gregorian dates", () => {
    expect(validDay("2028-02-29")).toBe(true);
    expect(validDay("2026-02-30")).toBe(false);
  });
});

describe("quotation eligibility", () => {
  const now = Date.parse("2026-12-09T00:00:00Z");
  const q = (status: string, expiresAt: string) => ({ _id: "q", status, expiresAt });
  it("accepts approved or shared unexpired quotes only", () => {
    expect(eligibleQuote(q("Approved", "2026-12-10T00:00:00Z"), now)).toBe(true);
    expect(eligibleQuote(q("Shared", "2026-12-10T00:00:00Z"), now)).toBe(true);
    expect(eligibleQuote(q("Draft", "2026-12-10T00:00:00Z"), now)).toBe(false);
    expect(eligibleQuote(q("Approved", "2026-12-08T00:00:00Z"), now)).toBe(false);
  });
  it("computes Expired without changing superseded history", () => {
    expect(quoteStatus(q("Approved", "2026-12-08T00:00:00Z"), now)).toBe("Expired");
    expect(quoteStatus(q("Superseded", "2026-12-08T00:00:00Z"), now)).toBe("Superseded");
  });
});

describe("payment request builder", () => {
  const base: PaymentForm = {
    invoiceId: "inv",
    kind: "Collection",
    businessDate: "2026-12-09",
    chargePaise: "1000",
    depositPaise: "0",
    method: "Bank record",
    reference: "UTR-1",
    reason: "",
    originalPaymentId: "",
    referenceKey: "key-123456",
  };
  const today = "2026-12-09";
  it("builds a collection with a stable reference key and no refund source", () => {
    const built = paymentPayload(base, today);
    expect(built).toEqual({
      payload: {
        invoiceId: "inv",
        kind: "Collection",
        businessDate: today,
        chargePaise: "1000",
        depositPaise: "0",
        method: "Bank record",
        reference: "UTR-1",
        referenceKey: "key-123456",
      },
    });
  });
  it("requires refund sources and reasons, and keeps credits charge-only", () => {
    expect(paymentPayload({ ...base, kind: "Refund", reason: "Return" }, today)).toHaveProperty(
      "error",
    );
    expect(
      paymentPayload({ ...base, kind: "Refund", originalPaymentId: "p1" }, today),
    ).toHaveProperty("error");
    const refund = paymentPayload(
      { ...base, kind: "Refund", originalPaymentId: "p1", reason: "Return" },
      today,
    );
    expect("payload" in refund && refund.payload).toMatchObject({
      originalPaymentId: "p1",
      reason: "Return",
    });
    expect(
      paymentPayload({ ...base, kind: "Credit", depositPaise: "1", reason: "x" }, today),
    ).toHaveProperty("error");
    const credit = paymentPayload({ ...base, kind: "Credit", reason: "Goodwill" }, today);
    expect("payload" in credit && credit.payload).not.toHaveProperty("method");
  });
  it("rejects future dates, zero amounts and missing references", () => {
    expect(paymentPayload({ ...base, businessDate: "2026-12-10" }, today)).toHaveProperty("error");
    expect(paymentPayload({ ...base, chargePaise: "0" }, today)).toHaveProperty("error");
    expect(paymentPayload({ ...base, reference: " " }, today)).toHaveProperty("error");
    expect(paymentPayload({ ...base, invoiceId: "" }, today)).toHaveProperty("error");
  });
});

describe("pricing forms", () => {
  it("validates package durations, duplicates and Base-only packages", () => {
    expect(packageError([{ nights: 7, amountPaise: "1" }], "Base")).toBe("");
    expect(packageError([{ nights: 6, amountPaise: "1" }], "Base")).toMatch(/5, 7, 14, 21 or 28/);
    expect(
      packageError(
        [
          { nights: 7, amountPaise: "1" },
          { nights: 7, amountPaise: "2" },
        ],
        "Base",
      ),
    ).toMatch(/Duplicate/);
    expect(packageError([{ nights: 7, amountPaise: "1" }], "Seasonal")).toMatch(/Base/);
  });
  it("builds rate and replacement payloads with every approved field", () => {
    const form = {
      unitId: "u1",
      kind: "Base" as const,
      from: "2026-12-01",
      to: "2027-01-01",
      validUntil: "2027-01-01",
      source: "Card",
      amounts: {
        nightlyPaise: "1000",
        depositPaise: "5000",
        maintenancePaise: "100",
        foodPaise: "200",
        feesPaise: "300",
        maxDiscountPaise: "400",
      },
      packages: [{ nights: 7, amountPaise: "6000" }],
      replacesRateRuleId: "r0",
    };
    expect(ratePayload(form)).toEqual({
      payload: {
        unitId: "u1",
        kind: "Base",
        from: "2026-12-01",
        to: "2027-01-01",
        validUntil: "2027-01-01",
        source: "Card",
        nightlyPaise: "1000",
        depositPaise: "5000",
        maintenancePaise: "100",
        foodPaise: "200",
        feesPaise: "300",
        maxDiscountPaise: "400",
        packages: [{ nights: 7, amountPaise: "6000" }],
        replacesRateRuleId: "r0",
      },
    });
    expect(ratePayload({ ...form, to: "2027-02-01" })).toHaveProperty("error");
  });
});

describe("quotation snapshot builder", () => {
  const editor: Editor = {
    mode: "create",
    enquiryId: "e",
    propertyId: "p",
    unitId: "u",
    checkIn: "2026-12-20",
    checkOut: "2026-12-27",
    quantity: "1",
    expiresAtIst: "2026-12-11T18:00",
    alias: "Guest",
    propertyPublicId: "pub",
    propertyName: "Prop",
    zone: "Z",
    roomLabel: "Room",
    guests: "2",
    basis: "Nightly",
    customApproved: false,
    customReason: "",
    lines: [line("700000", 1200), line("1999", 1800, true, 3)],
    discountPaise: "0",
    depositPaise: "500000",
    tokenPaise: "0",
    terms: "Terms",
    cancellationTerms: "",
    extensionTerms: "",
    paymentInstruction: "",
    appliedRates: [
      {
        rateRuleId: "r",
        from: "2026-12-20",
        to: "2026-12-27",
        kind: "Base",
        amountPaise: "100000",
        source: "Card",
      },
    ],
    pricing: null,
  };
  it("serializes every line and applied rate with reconciled totals", () => {
    const built = buildQuoteSnapshot(editor);
    expect("snapshot" in built && built.snapshot).toMatchObject({
      lines: editor.lines,
      appliedRates: editor.appliedRates,
      guests: 2,
      depositPaise: "500000",
      totalPaise: String(700000n + 84000n + 5997n + 500000n),
    });
    expect("snapshot" in built && built.snapshot).not.toHaveProperty("cancellationTerms");
  });
  it("refuses snapshots without approved pricing, terms or custom approval", () => {
    expect(buildQuoteSnapshot({ ...editor, appliedRates: [] })).toHaveProperty("error");
    expect(buildQuoteSnapshot({ ...editor, terms: " " })).toHaveProperty("error");
    expect(buildQuoteSnapshot({ ...editor, basis: "Custom", customApproved: true })).toHaveProperty(
      "error",
    );
  });
});

describe("booking and invoice selectors", () => {
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const booking = {
    _id: "b1",
    quoteId: "q1",
    enquiryId: "e1",
    unitId: "u1",
    quantity: 1,
    checkIn: "2026-12-20",
    checkOut: "2026-12-27",
    status: "Checked-in",
  };
  const quote = (id: string, extra: Record<string, unknown>) => ({
    _id: id,
    status: "Approved",
    expiresAt: future,
    enquiryId: "e1",
    unitId: "u1",
    quantity: 1,
    checkIn: "2026-12-27",
    checkOut: "2027-01-01",
    ...extra,
  });
  it("offers only compatible extension quotes starting at the current checkout", () => {
    const quotes = [
      quote("ok", {}),
      quote("q1", {}),
      quote("gap", { checkIn: "2026-12-28" }),
      quote("unit", { unitId: "u2" }),
      quote("qty", { quantity: 2 }),
      quote("draft", { status: "Draft" }),
      quote("used", {}),
    ];
    const bookings = [booking, { ...booking, _id: "b2", quoteId: "used", status: "Confirmed" }];
    expect(extensionCandidates(booking, quotes, bookings).map((q) => q._id)).toEqual(["ok"]);
  });
  it("matches invoice reservations confirmed from or extended by a quote", () => {
    const extended = { ...booking, checkOut: "2027-01-01" };
    expect(matchingBookings(quote("ext", {}), [extended]).map((b) => b._id)).toEqual(["b1"]);
    expect(matchingBookings(quote("ext", {}), [booking])).toEqual([]);
    expect(matchingBookings(quote("q1", {}), [{ ...booking, status: "Cancelled" }])).toEqual([]);
  });
  it("requires GSTIN and address before an issuer is marked verified", () => {
    expect(issuerPayload({ entity: "E", gstin: "", address: "", verified: true })).toHaveProperty(
      "error",
    );
    expect(issuerPayload({ entity: "E", gstin: "", address: "", verified: false })).toEqual({
      issuer: { entity: "E", verified: false },
    });
  });
});

describe("cohort, settings and report builders", () => {
  it("sends members as a positive head count", () => {
    const form = {
      name: "C",
      employer: "E",
      propertyId: "",
      quoteId: "q",
      checkIn: "2026-12-20",
      checkOut: "2026-12-27",
      members: "4",
      allowancePaise: "100",
      funding: "Employer" as const,
    };
    expect(cohortPayload(form)).toEqual({
      payload: {
        name: "C",
        employer: "E",
        checkIn: "2026-12-20",
        checkOut: "2026-12-27",
        members: 4,
        allowancePaise: "100",
        funding: "Employer",
        quoteId: "q",
      },
    });
    expect(cohortPayload({ ...form, members: "0" })).toHaveProperty("error");
    expect(cohortPayload({ ...form, checkOut: "2026-12-20" })).toHaveProperty("error");
  });
  it("omits empty finance values so stored settings are preserved", () => {
    const built = settingsPayload({
      zones: "North, South",
      open: "09:00",
      close: "18:00",
      routingPhone: "",
      entity: "",
      gstin: "",
      address: "",
      issuerVerified: false,
      paymentInstruction: "",
      paymentVerified: true,
    });
    expect(built).toEqual({
      payload: {
        zones: ["North", "South"],
        hours: { open: "09:00", close: "18:00" },
        finance: { paymentVerified: true },
      },
    });
  });
  it("builds report URLs with optional date filters", () => {
    expect(reportQuery("finance", "2026-12-01", "", "csv")).toBe(
      "/reports/finance?format=csv&from=2026-12-01",
    );
  });
});
