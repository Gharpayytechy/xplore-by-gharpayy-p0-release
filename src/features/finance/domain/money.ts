import { lineSchema, type Line } from "./finance-schema";

export function money(value: string | number): number {
  const s = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s))
    throw new Error("Use non-negative INR with at most two decimal places.");
  const [whole, fraction = ""] = s.split(".");
  const result = BigInt(whole ?? "0") * 100n + BigInt(fraction.padEnd(2, "0"));
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large.");
  return Number(result);
}

export const inr = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(value / 100);

export function safe(value: number) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new Error("Use valid integer paise amounts.");
  return value;
}

function ratio(n: number, a: number, b: number) {
  return Number((BigInt(n) * BigInt(a) + BigInt(Math.floor(b / 2))) / BigInt(b));
}

export function totals(lines: Line[], discount: number, deposit: number, token: number) {
  if (!lines.length) throw new Error("Add at least one charge line.");
  safe(discount);
  safe(deposit);
  safe(token);
  const parsed = lines.map((l) => lineSchema.parse(l));
  const amounts = parsed.map((l) => safe(l.unitPaise * l.quantity));
  const gross = safe(amounts.reduce((a, b) => a + b, 0));
  if (discount > gross) throw new Error("Discount cannot exceed charges or consume deposit.");
  let left = discount;
  const discounted = amounts.map((amount, index) => {
    const d =
      index === amounts.length - 1
        ? left
        : Math.min(left, gross ? Number((BigInt(discount) * BigInt(amount)) / BigInt(gross)) : 0);
    left -= d;
    return amount - d;
  });
  let net = 0;
  let tax = 0;
  const details = parsed.map((line, i) => {
    const amount = discounted[i] ?? 0;
    const t = line.inclusive
      ? ratio(amount, line.taxBps, 10000 + line.taxBps)
      : ratio(amount, line.taxBps, 10000);
    const n = line.inclusive ? amount - t : amount;
    net = safe(net + n);
    tax = safe(tax + t);
    return { net: n, tax: t, total: n + t };
  });
  const charges = safe(net + tax);
  const total = safe(charges + deposit);
  if (token > total) throw new Error("Booking token cannot exceed total including deposit.");
  return { net, tax, charges, total, balance: total - token, details };
}
