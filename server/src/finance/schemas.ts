import { z } from "zod";

export const offerSnapshotSchema = z.strictObject({
  alias: z.string().max(200),
  propertyPublicId: z.string().max(120),
  propertyName: z.string().max(200),
  zone: z.string().max(120),
  roomLabel: z.string().max(200),
  guests: z.number().int().positive(),
  basis: z.enum(["Nightly", "Package", "Custom"]),
  appliedRates: z.array(
    z.strictObject({
      rateRuleId: z.string().regex(/^[a-f0-9]{24}$/i),
      from: z.string(),
      to: z.string(),
      kind: z.enum(["Base", "Weekday", "Weekend", "Seasonal"]),
      amountPaise: z.coerce.bigint().nonnegative(),
      packageNights: z.number().int().positive().optional(),
      source: z.string().max(200),
    }),
  ),
  lines: z.array(
    z.strictObject({
      lineId: z.string().max(80),
      label: z.string().max(200),
      quantity: z.number().int().positive(),
      unitPaise: z.coerce.bigint().nonnegative(),
      taxBps: z.number().int().min(0).max(10000),
      taxInclusive: z.boolean(),
    }),
  ),
  discountPaise: z.coerce.bigint().nonnegative(),
  depositPaise: z.coerce.bigint().nonnegative(),
  tokenPaise: z.coerce.bigint().nonnegative(),
  netPaise: z.coerce.bigint().nonnegative(),
  taxPaise: z.coerce.bigint().nonnegative(),
  chargesPaise: z.coerce.bigint().nonnegative(),
  totalPaise: z.coerce.bigint().nonnegative(),
  balancePaise: z.coerce.bigint().nonnegative(),
  terms: z.string().max(4000),
  customApproved: z.boolean(),
  cancellationTerms: z.string().max(2000).optional(),
  extensionTerms: z.string().max(2000).optional(),
  paymentInstruction: z.string().max(2000).optional(),
  customReason: z.string().max(1000).optional(),
});

export const invoiceIssuerSchema = z
  .strictObject({
    entity: z.string().min(1).max(200),
    gstin: z.string().max(30).optional(),
    address: z.string().max(1000).optional(),
    verified: z.boolean(),
  })
  .superRefine((value, ctx) => {
    if (value.verified && (!value.gstin || !value.address))
      ctx.addIssue({
        code: "custom",
        path: ["verified"],
        message: "Verified issuers require approved issuer details.",
      });
  });
