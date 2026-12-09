// Commercial workflow integrity on an isolated, randomly named database on the Xplore replica
// set. Synthetic fixtures live only in that throwaway database; xplore_dev is never touched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import mongoose from "mongoose";
import { createApp } from "../dist/app.js";
import { createAuthRouter } from "../dist/auth/routes.js";
import { secret } from "../dist/auth/security.js";
import { loadSchemaManifest } from "../dist/database/schema-manifest.js";
import { dropTemporaryDatabase } from "./temporary-database.mjs";

const day = (offset, from = new Date(Date.now() + 330 * 60_000)) => {
  const d = new Date(`${from.toISOString().slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const nightsOf = (from, to) => {
  const out = [];
  for (
    let d = new Date(`${from}T00:00:00Z`);
    d < new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  )
    out.push(d.toISOString().slice(0, 10));
  return out;
};

/** Independent port of the approved money.totals arithmetic, for building valid snapshots. */
function totals(lines, discount, deposit, token) {
  const ratio = (n, a, b) => (n * a + b / 2n) / b;
  const amounts = lines.map((l) => BigInt(l.quantity) * BigInt(l.unitPaise));
  const gross = amounts.reduce((a, b) => a + b, 0n);
  let left = discount;
  let net = 0n;
  let tax = 0n;
  lines.forEach((l, i) => {
    const share =
      i === amounts.length - 1
        ? left
        : [left, (discount * amounts[i]) / gross].reduce((a, b) => (a < b ? a : b));
    left -= share;
    const amount = amounts[i] - share;
    const bps = BigInt(l.taxBps);
    const t = l.taxInclusive ? ratio(amount, bps, 10000n + bps) : ratio(amount, bps, 10000n);
    net += l.taxInclusive ? amount - t : amount;
    tax += t;
  });
  const charges = net + tax;
  const total = charges + deposit;
  return { net, tax, charges, total, balance: total - token };
}

function snapshot({
  rates,
  rent,
  extraLines = [],
  discount = 0n,
  deposit = 0n,
  token = 0n,
  basis = "Nightly",
  customApproved = false,
  customReason,
}) {
  const lines = [
    {
      lineId: "rent",
      label: "Stay",
      quantity: 1,
      unitPaise: String(rent),
      taxBps: 1200,
      taxInclusive: false,
    },
    ...extraLines,
  ];
  const t = totals(lines, discount, deposit, token);
  return {
    alias: "Synthetic guest",
    propertyPublicId: "synthetic-property",
    propertyName: "Synthetic Property",
    zone: "Test",
    roomLabel: "Room A",
    guests: 1,
    basis,
    appliedRates: rates,
    lines,
    discountPaise: String(discount),
    depositPaise: String(deposit),
    tokenPaise: String(token),
    netPaise: String(t.net),
    taxPaise: String(t.tax),
    chargesPaise: String(t.charges),
    totalPaise: String(t.total),
    balancePaise: String(t.balance),
    terms: "Synthetic terms",
    customApproved,
    ...(customReason && { customReason }),
  };
}

test(
  "commercial workflows enforce pricing, inventory, ledger and authorization integrity",
  { skip: process.env.XPLORE_AUTH_INTEGRATION !== "1", timeout: 180_000 },
  async (t) => {
    const uri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
    const dbName = "xplore_auth_test_" + randomBytes(5).toString("hex");
    // Runs even when the test fails, and only for this run's own database.
    t.after(() => dropTemporaryDatabase(uri, dbName));
    const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB_NAME: dbName, NODE_ENV: "test" };
    const cli = (args, input) =>
      spawnSync(process.execPath, ["dist/auth/local-admin.js", ...args], {
        cwd: new URL("../", import.meta.url),
        env,
        input,
        encoding: "utf8",
        timeout: 15_000,
      });
    const adminEmail = "admin@example.test";
    const adminPassword = secret();
    assert.equal(cli(["provision"]).status, 0);
    assert.equal(
      cli(["bootstrap", adminEmail, "Synthetic Admin", "9000000000"], adminPassword).status,
      0,
    );
    const connection = await mongoose
      .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
      .asPromise();
    const origin = "http://localhost:8080";
    const origins = new Set([origin]);
    const server = createServer(
      createApp(
        origins,
        () => {},
        () => false,
        createAuthRouter(() => connection, loadSchemaManifest(), origins),
      ),
    );
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      const raw = (path, { method = "GET", body, cookie, csrf = true } = {}) =>
        fetch(base + path, {
          method,
          headers: {
            Origin: origin,
            ...(csrf && { "X-Xplore-CSRF": "1" }),
            ...(cookie && { Cookie: cookie }),
            ...(body && { "Content-Type": "application/json" }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
      async function call(path, status, options = {}) {
        const response = await raw(path, options);
        const text = await response.text();
        assert.equal(
          response.status,
          status,
          `${options.method ?? "GET"} ${path}: ${response.status} instead of ${status} ${text.slice(0, 300)}`,
        );
        const cookie = response.headers.get("set-cookie")?.split(";")[0];
        return {
          data:
            text && response.headers.get("content-type")?.includes("json")
              ? JSON.parse(text).data
              : text,
          cookie,
          response,
        };
      }
      const login = async (email, password) =>
        (
          await call("/auth/company/login", 200, {
            method: "POST",
            body: {
              email,
              password,
              role:
                (await connection.db.collection("users").findOne({ email }))?.role ?? "Customer",
            },
          })
        ).cookie;
      const admin = await login(adminEmail, adminPassword);
      const as = (cookie) => ({
        get: (p, s = 200) => call(p, s, { cookie }).then((r) => r.data),
        post: (p, body, s = 200) =>
          call(p, s, { method: "POST", body, cookie }).then((r) => r.data),
        patch: (p, body, s = 200) =>
          call(p, s, { method: "PATCH", body, cookie }).then((r) => r.data),
      });
      const A = as(admin);
      async function staff(role, email) {
        const initial = secret();
        const created = await A.post("/staff/users", {
          email,
          displayName: `Synthetic ${role}`,
          mobile: email.startsWith("staff2") ? "9000000004" : "9000000003",
          role,
          password: initial,
          confirmPassword: initial,
        });
        assert.equal(created.temporaryPassword, undefined);
        return as(await login(email, initial));
      }
      // Two Staff accounts: Staff is a multi-user role.
      const S = await staff("Staff", "staff@example.test");
      const S2 = await staff("Staff", "staff2@example.test");

      // Fixtures: one property, a room with one child bed, confirmed availability, enquiries.
      const property = await A.post("/properties", {
        publicId: "synthetic-property",
        name: "Synthetic Property",
        locality: "Test",
        roomOptions: ["Room"],
        publishedFacts: [],
        photos: [],
        provenance: [],
        state: "Draft",
      });
      const room = await A.post("/units", {
        propertyId: property._id,
        code: "R1",
        name: "Room A",
        roomType: "Room",
        kind: "Room",
        capacity: 2,
      });
      const bed = await A.post("/units", {
        propertyId: property._id,
        code: "R1-B1",
        name: "Bed 1",
        roomType: "Room",
        kind: "Bed",
        capacity: 1,
        parentUnitId: room._id,
      });
      for (const unit of [room, bed])
        await A.post("/availability/range", {
          unitId: unit._id,
          from: day(0),
          to: day(70),
          state: "Confirmed",
          capacity: 1,
        });
      const enquiry = async (alias) =>
        String(
          (
            await connection.db.collection("enquiries").insertOne({
              kind: "Stay",
              channel: "Staff",
              alias,
              stage: "Qualified",
              consent: { state: "Recorded" },
              archived: false,
              revision: 1,
              createdAt: new Date(),
              updatedAt: new Date(),
            })
          ).insertedId,
        );
      const [E1, E2, E3, E4, E5] = await Promise.all(["E1", "E2", "E3", "E4", "E5"].map(enquiry));

      // ---------------- Pricing ----------------
      const rule = (unitId, extra) =>
        A.post("/rate-rules", {
          unitId,
          from: day(0),
          to: day(90),
          validUntil: day(90),
          kind: "Base",
          packages: [],
          depositPaise: "500000",
          maintenancePaise: "0",
          foodPaise: "0",
          feesPaise: "0",
          maxDiscountPaise: "50000",
          source: "Synthetic rate card",
          ...extra,
        });
      await A.post(
        "/rate-rules",
        {
          unitId: room._id,
          from: day(0),
          to: day(90),
          validUntil: day(90),
          kind: "Base",
          packages: [
            { nights: 7, amountPaise: "1" },
            { nights: 7, amountPaise: "2" },
          ],
          depositPaise: "0",
          maintenancePaise: "0",
          foodPaise: "0",
          feesPaise: "0",
          maxDiscountPaise: "0",
          source: "x",
        },
        400,
      );
      await A.post(
        "/rate-rules",
        {
          unitId: room._id,
          from: day(0),
          to: day(90),
          validUntil: day(90),
          kind: "Base",
          packages: [{ nights: 6, amountPaise: "1" }],
          depositPaise: "0",
          maintenancePaise: "0",
          foodPaise: "0",
          feesPaise: "0",
          maxDiscountPaise: "0",
          source: "x",
        },
        400,
      );
      const D0 = day(14);
      const baseRule = await rule(room._id, {
        nightlyPaise: "100000",
        packages: [{ nights: 7, amountPaise: "600000" }],
      });
      const weekend = await rule(room._id, { kind: "Weekend", nightlyPaise: "120000" });
      const seasonal = await rule(room._id, {
        kind: "Seasonal",
        from: day(16),
        to: day(18),
        nightlyPaise: "150000",
      });
      const unapproved = await rule(room._id, { kind: "Weekday", nightlyPaise: "90000" });
      const bedBase = await rule(bed._id, { nightlyPaise: "50000" });
      await call("/rate-rules", 409, {
        method: "POST",
        cookie: admin,
        body: {
          unitId: room._id,
          from: day(10),
          to: day(20),
          validUntil: day(90),
          kind: "Base",
          packages: [],
          nightlyPaise: "1",
          depositPaise: "0",
          maintenancePaise: "0",
          foodPaise: "0",
          feesPaise: "0",
          maxDiscountPaise: "0",
          source: "Overlap",
        },
      });
      for (const r of [baseRule, weekend, seasonal, bedBase])
        await A.post(`/rate-rules/${r._id}/approve`, {});
      await A.post(`/rate-rules/${baseRule._id}/approve`, {}, 409);
      await S.post("/rate-rules", {}, 400); // Staff may draft rules (body invalid here)
      await S.post(`/rate-rules/${baseRule._id}/approve`, {}, 403); // approval is Super Admin only

      const price = (unitId, checkIn, nights, basis = "Nightly") =>
        A.get(
          `/rate-rules/calculate?unitId=${unitId}&day=${checkIn}&nights=${nights}&basis=${basis}`,
        );
      const nightly = await price(room._id, D0, 7);
      // Precedence: Seasonal > Weekend/Weekday > Base, per night; unapproved Weekday ignored.
      const expectedRent = nightsOf(D0, day(21)).reduce((sum, d) => {
        const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
        return (
          sum + (d >= day(16) && d < day(18) ? 150000n : [0, 6].includes(dow) ? 120000n : 100000n)
        );
      }, 0n);
      assert.equal(BigInt(nightly.rentPaise), expectedRent);
      assert.ok(nightly.appliedRates.every((r) => r.rateRuleId !== unapproved._id));
      assert.ok(nightly.appliedRates.some((r) => r.rateRuleId === seasonal._id));
      const pkg = await price(room._id, D0, 7, "Package");
      assert.equal(pkg.rentPaise, "600000");
      await A.get(`/rate-rules/calculate?unitId=${room._id}&day=${D0}&nights=5&basis=Package`, 404);

      // ---------------- Quotations ----------------
      const expiresAt = new Date(Date.now() + 2 * 86_400_000).toISOString();
      const quoteBody = (enquiryId, unitId, checkIn, checkOut, snap) => ({
        enquiryId,
        unitId,
        checkIn,
        checkOut,
        quantity: 1,
        expiresAt,
        snapshot: snap,
      });
      const good = snapshot({
        rates: nightly.appliedRates,
        rent: BigInt(nightly.rentPaise),
        deposit: 500000n,
      });
      const mutateRate = (patch) =>
        nightly.appliedRates.map((r, i) => (i === 0 ? { ...r, ...patch } : r));
      const invalidSnapshots = {
        fabricated: snapshot({
          rates: mutateRate({ rateRuleId: new mongoose.Types.ObjectId().toString() }),
          rent: BigInt(nightly.rentPaise),
        }),
        unapproved: snapshot({
          rates: [
            ...nightly.appliedRates,
            {
              rateRuleId: unapproved._id,
              from: D0,
              to: day(21),
              kind: "Weekday",
              amountPaise: "90000",
              source: "Synthetic rate card",
            },
          ],
          rent: BigInt(nightly.rentPaise),
        }),
        wrongUnit: snapshot({
          rates: mutateRate({ rateRuleId: bedBase._id }),
          rent: BigInt(nightly.rentPaise),
        }),
        wrongDates: snapshot({
          rates: mutateRate({ from: day(0) }),
          rent: BigInt(nightly.rentPaise),
        }),
        wrongAmount: snapshot({
          rates: mutateRate({ amountPaise: "99999" }),
          rent: BigInt(nightly.rentPaise),
        }),
        missingCoverage: snapshot({
          rates: nightly.appliedRates.slice(1),
          rent: BigInt(nightly.rentPaise),
        }),
        rentMismatch: snapshot({
          rates: nightly.appliedRates,
          rent: BigInt(nightly.rentPaise) - 1n,
        }),
        discountAboveLimit: snapshot({
          rates: nightly.appliedRates,
          rent: BigInt(nightly.rentPaise),
          discount: 50001n,
        }),
        customWithoutReason: snapshot({
          rates: nightly.appliedRates,
          rent: 1n,
          basis: "Custom",
          customApproved: true,
        }),
        arithmetic: { ...good, totalPaise: String(BigInt(good.totalPaise) + 1n) },
        noLines: { ...good, lines: [] },
      };
      for (const [name, snap] of Object.entries(invalidSnapshots)) {
        const response = await raw("/quotes", {
          method: "POST",
          cookie: admin,
          body: quoteBody(E1, room._id, D0, day(21), snap),
        });
        assert.equal(response.status, 400, `invalid snapshot accepted: ${name}`);
      }
      await S.post("/quotes", {}, 400); // Staff may draft quotations (body invalid here)
      const multiLine = snapshot({
        rates: nightly.appliedRates,
        rent: BigInt(nightly.rentPaise),
        discount: 33333n,
        deposit: 500000n,
        token: 100000n,
        extraLines: [
          {
            lineId: "fees",
            label: "Fees",
            quantity: 3,
            unitPaise: "1999",
            taxBps: 1800,
            taxInclusive: true,
          },
        ],
      });
      const q1 = await A.post("/quotes", quoteBody(E1, room._id, D0, day(21), multiLine));
      assert.equal(q1.status, "Draft");
      assert.equal(q1.snapshot.lines.length, 2);
      await A.patch(`/quotes/${q1._id}`, { snapshot: invalidSnapshots.wrongAmount }, 400);
      const edited = await A.patch(`/quotes/${q1._id}`, {
        snapshot: { ...multiLine, terms: "Edited terms" },
      });
      assert.equal(edited.snapshot.terms, "Edited terms");
      assert.equal(edited.snapshot.lines.length, 2);
      // Custom pricing can only be granted by quotes.approve holders (Super Admin only).
      const custom = snapshot({
        rates: nightly.appliedRates,
        rent: 700000n,
        basis: "Custom",
        customApproved: true,
        customReason: "Corporate approval",
      });
      await S.post("/quotes", quoteBody(E2, room._id, D0, day(21), custom), 403);
      const customQuote = await A.post("/quotes", quoteBody(E2, room._id, D0, day(21), custom));
      assert.equal(customQuote.snapshot.basis, "Custom");
      // Tampered stored snapshot is rejected at approval.
      await connection.db
        .collection("quotes")
        .updateOne(
          { _id: new mongoose.Types.ObjectId(customQuote._id) },
          { $set: { "snapshot.totalPaise": 1n } },
        );
      await A.post(`/quotes/${customQuote._id}/approve`, {}, 400);
      await S.post(`/quotes/${q1._id}/approve`, {}, 403);
      const approved = await A.post(`/quotes/${q1._id}/approve`, {});
      assert.equal(approved.status, "Approved");
      await A.patch(`/quotes/${q1._id}`, { snapshot: multiLine }, 409);
      await A.post(`/quotes/${q1._id}/approve`, {}, 409);
      await S2.post(`/quotes/${q1._id}/share`, {}); // Staff share approved quotations
      await A.post(
        `/quotes/${q1._id}/revise`,
        { snapshot: invalidSnapshots.fabricated, expiresAt },
        400,
      );
      const revision = await A.post(`/quotes/${q1._id}/revise`, { snapshot: good, expiresAt });
      assert.equal(revision.version, 2);
      const history = await A.get(`/quotes/${revision._id}/history`);
      assert.deepEqual(
        history.map((h) => [h.version, h.status]),
        [
          [1, "Superseded"],
          [2, "Draft"],
        ],
      );
      assert.equal(history[0].snapshot.lines.length, 2, "historical snapshot preserved");
      await A.post(`/quotes/${q1._id}/revise`, { snapshot: good, expiresAt }, 409);
      const q2 = await A.post(`/quotes/${revision._id}/approve`, {});

      // ---------------- Bookings ----------------
      await A.post("/bookings", { quoteId: q1._id }, 409); // superseded
      const booking = await A.post("/bookings", { quoteId: q2._id });
      assert.equal(booking.checkOut, day(21));
      await A.post("/bookings", { quoteId: q2._id }, 409);
      const cells = async (unitId, from, to) =>
        (await A.get(`/availability?unitId=${unitId}&from=${from}&to=${to}`)).map(
          (c) => c.reservedCount,
        );
      assert.deepEqual(await cells(room._id, D0, day(21)), Array(7).fill(1));
      // Child bed overlapping the booked parent room is refused.
      const bedRates = await price(bed._id, D0, 7);
      const approveQuote = async (enq, unitId, checkIn, checkOut, priced) => {
        const q = await A.post(
          "/quotes",
          quoteBody(
            enq,
            unitId,
            checkIn,
            checkOut,
            snapshot({ rates: priced.appliedRates, rent: BigInt(priced.rentPaise) }),
          ),
        );
        return A.post(`/quotes/${q._id}/approve`, {});
      };
      const bedQuote = await approveQuote(E2, bed._id, D0, day(21), bedRates);
      await A.post("/bookings", { quoteId: bedQuote._id }, 409);
      // Concurrent parent-room and child-bed bookings: exactly one wins.
      const W = day(40);
      const roomW = await approveQuote(E3, room._id, W, day(45), await price(room._id, W, 5));
      const bedW = await approveQuote(E4, bed._id, W, day(45), await price(bed._id, W, 5));
      const raced = await Promise.all(
        [roomW, bedW].map((q) =>
          raw("/bookings", { method: "POST", cookie: admin, body: { quoteId: q._id } }),
        ),
      );
      assert.deepEqual(raced.map((r) => r.status).sort(), [200, 409]);
      const winner = await raced.find((r) => r.status === 200).json();
      // Exactly-once cancellation release.
      await A.post(`/bookings/${winner.data._id}/cancel`, {}, 400);
      const cancels = await Promise.all(
        [1, 2].map(() =>
          raw(`/bookings/${winner.data._id}/cancel`, {
            method: "POST",
            cookie: admin,
            body: { reason: "Guest withdrew" },
          }),
        ),
      );
      assert.deepEqual(cancels.map((r) => r.status).sort(), [200, 409]);
      assert.deepEqual(await cells(winner.data.unitId, W, day(45)), Array(5).fill(0));

      // Extension: distinct eligible quote starting at checkout; failures roll back.
      await A.post(
        `/bookings/${booking._id}/extend`,
        { quoteId: q2._id, reason: "Stay longer" },
        409,
      ); // not checked in
      await A.post(`/bookings/${booking._id}/check-in`, {});
      const extPriced = await price(room._id, day(21), 5);
      const extQuote = await approveQuote(E1, room._id, day(21), day(26), extPriced);
      await A.post(`/bookings/${booking._id}/extend`, { quoteId: q2._id, reason: "Reuse" }, 409);
      await A.post(`/bookings/${booking._id}/extend`, { quoteId: extQuote._id }, 400);
      const gapQuote = await approveQuote(
        E1,
        room._id,
        day(22),
        day(27),
        await price(room._id, day(22), 5),
      );
      await A.post(
        `/bookings/${booking._id}/extend`,
        { quoteId: gapQuote._id, reason: "Gap" },
        409,
      );
      await A.post("/availability/range", {
        unitId: room._id,
        from: day(24),
        to: day(25),
        state: "Blocked",
        capacity: 0,
        reason: "Repair",
      });
      await A.post(
        `/bookings/${booking._id}/extend`,
        { quoteId: extQuote._id, reason: "Stay longer" },
        409,
      );
      assert.deepEqual(
        await cells(room._id, day(21), day(24)),
        [0, 0, 0],
        "failed extension rolled back",
      );
      assert.equal((await A.get(`/bookings/${booking._id}`)).checkOut, day(21));
      await A.post("/availability/range", {
        unitId: room._id,
        from: day(24),
        to: day(25),
        state: "Confirmed",
        capacity: 1,
      });
      const extended = await A.post(`/bookings/${booking._id}/extend`, {
        quoteId: extQuote._id,
        reason: "Stay longer",
      });
      assert.equal(extended.checkOut, day(26));
      assert.equal(extended.quoteId, q2._id, "original quote reference is immutable");
      assert.deepEqual(await cells(room._id, D0, day(26)), Array(12).fill(1));

      // ---------------- Invoices ----------------
      const issuer = { entity: "Synthetic Issuer", verified: false };
      const doc = (extra) => ({
        quoteId: q2._id,
        kind: "Invoice",
        documentDate: day(0),
        dueDate: day(7),
        issuer,
        ...extra,
      });
      await A.post("/invoices", doc(), 400); // Invoice needs a reservation
      await A.post("/invoices", doc({ bookingId: booking._id, dueDate: day(-1) }), 400);
      await A.post(
        "/invoices",
        doc({ bookingId: booking._id, issuer: { entity: "X", verified: true } }),
        400,
      );
      await A.post("/invoices", doc({ bookingId: booking._id, snapshot: {} }), 400);
      await S.post("/invoices", doc({ bookingId: booking._id, snapshot: {} }), 400); // may draft
      const invoice = await A.post("/invoices", doc({ bookingId: booking._id }));
      await A.post("/invoices", doc({ bookingId: booking._id }), 409);
      const proforma = await A.post("/invoices", doc({ kind: "Pro forma" }));
      const extInvoice = await A.post("/invoices", {
        ...doc({ bookingId: booking._id }),
        quoteId: extQuote._id,
      });
      await A.patch(`/invoices/${invoice._id}`, { snapshot: {} }, 400);
      await A.patch(`/invoices/${invoice._id}`, { dueDate: day(-3) }, 400);
      const editedInvoice = await A.patch(`/invoices/${invoice._id}`, {
        dueDate: day(10),
        issuer: { entity: "Edited Issuer", verified: false },
      });
      assert.equal(editedInvoice.issuer.entity, "Edited Issuer");
      assert.equal(String(editedInvoice.snapshot.totalPaise), String(q2.snapshot.totalPaise));
      await S.post(`/invoices/${invoice._id}/issue`, {}, 403);
      const issued = await A.post(`/invoices/${invoice._id}/issue`, {});
      assert.match(issued.number, /^INV-\d+$/);
      await A.patch(`/invoices/${invoice._id}`, { dueDate: day(12) }, 409);
      await A.post(`/invoices/${invoice._id}/issue`, {}, 409);
      await A.post(`/invoices/${proforma._id}/issue`, {});
      await A.post(`/invoices/${extInvoice._id}/issue`, {});

      // ---------------- Payments ----------------
      const charges = BigInt(String(q2.snapshot.chargesPaise));
      const pay = (extra) => ({
        invoiceId: invoice._id,
        businessDate: day(0),
        method: "Bank record",
        reference: "Synthetic ref",
        ...extra,
      });
      await A.post(
        "/payments",
        pay({ invoiceId: proforma._id, kind: "Collection", chargePaise: "1", depositPaise: "0" }),
        409,
      );
      await A.post(
        "/payments",
        pay({ kind: "Collection", chargePaise: "0", depositPaise: "0" }),
        400,
      );
      await A.post(
        "/payments",
        pay({ kind: "Collection", chargePaise: "1", depositPaise: "0", businessDate: day(1) }),
        400,
      );
      await A.post(
        "/payments",
        pay({ kind: "Collection", chargePaise: String(charges + 1n), depositPaise: "0" }),
        409,
      );
      await A.post(
        "/payments",
        pay({ kind: "Collection", chargePaise: "0", depositPaise: "500001" }),
        409,
      );
      for (const kind of ["Refund", "Credit", undefined, "collection"])
        await S.post(
          "/payments",
          { ...pay({ kind: "Collection", chargePaise: "1", depositPaise: "0" }), kind },
          403,
        );
      await call("/payments", 403, {
        method: "POST",
        cookie: admin,
        csrf: false,
        body: pay({ kind: "Collection", chargePaise: "1", depositPaise: "0" }),
      });
      const key = randomUUID();
      const first = await A.post(
        "/payments",
        pay({
          kind: "Collection",
          chargePaise: "100000",
          depositPaise: "500000",
          referenceKey: key,
        }),
      );
      const replay = await A.post(
        "/payments",
        pay({
          kind: "Collection",
          chargePaise: "100000",
          depositPaise: "500000",
          referenceKey: key,
        }),
      );
      assert.equal(replay._id, first._id, "idempotent replay returns the original entry");
      await A.post(
        "/payments",
        pay({
          kind: "Collection",
          chargePaise: "100001",
          depositPaise: "500000",
          referenceKey: key,
        }),
        409,
      );
      // Concurrent collections that each fit but together overpay: exactly one succeeds.
      const remaining = charges - 100000n;
      const portion = remaining / 2n + 1n;
      const concurrent = await Promise.all(
        [1, 2].map(() =>
          raw("/payments", {
            method: "POST",
            cookie: admin,
            body: pay({ kind: "Collection", chargePaise: String(portion), depositPaise: "0" }),
          }),
        ),
      );
      assert.deepEqual(concurrent.map((r) => r.status).sort(), [200, 409]);
      const second = (await concurrent.find((r) => r.status === 200).json()).data;
      let detail = await A.get(`/invoices/${invoice._id}`);
      assert.equal(detail.balances.paidPaise, String(100000n + portion));
      assert.equal(detail.balances.heldDepositPaise, "500000");
      assert.equal(detail.balances.chargeBalancePaise, String(charges - 100000n - portion));
      assert.equal(detail.payments.length, 2);
      // Refunds: reason and same-invoice source required; charges refundable only after credit.
      await A.post(
        "/payments",
        pay({ kind: "Refund", chargePaise: "0", depositPaise: "1", originalPaymentId: first._id }),
        400,
      );
      await A.post(
        "/payments",
        pay({ kind: "Refund", chargePaise: "0", depositPaise: "1", reason: "Return" }),
        400,
      );
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "0",
          depositPaise: "1",
          reason: "Return",
          originalPaymentId: new mongoose.Types.ObjectId().toString(),
        }),
        409,
      );
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "1",
          depositPaise: "0",
          reason: "Return",
          originalPaymentId: first._id,
        }),
        409,
      );
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "0",
          depositPaise: "1",
          reason: "Return",
          originalPaymentId: second._id,
        }),
        409,
      );
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "0",
          depositPaise: "500001",
          reason: "Return",
          originalPaymentId: first._id,
        }),
        409,
      );
      // Credit the open balance plus 50000 so exactly 50000 of collected charges becomes refundable.
      const credit = charges - 100000n - portion + 50000n;
      await A.post(
        "/payments",
        {
          invoiceId: invoice._id,
          businessDate: day(0),
          kind: "Credit",
          chargePaise: "1",
          depositPaise: "0",
        },
        400,
      );
      await A.post(
        "/payments",
        {
          invoiceId: invoice._id,
          businessDate: day(0),
          kind: "Credit",
          chargePaise: String(charges + 1n),
          depositPaise: "0",
          reason: "Too much",
        },
        409,
      );
      await A.post("/payments", {
        invoiceId: invoice._id,
        businessDate: day(0),
        kind: "Credit",
        chargePaise: String(credit),
        depositPaise: "0",
        reason: "Goodwill",
      });
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "50001",
          depositPaise: "0",
          reason: "Return",
          originalPaymentId: first._id,
        }),
        409,
      );
      await A.post(
        "/payments",
        pay({
          kind: "Refund",
          chargePaise: "50000",
          depositPaise: "200000",
          reason: "Return",
          originalPaymentId: first._id,
        }),
      );
      detail = await A.get(`/invoices/${invoice._id}`);
      assert.equal(detail.balances.creditedPaise, String(credit));
      assert.equal(detail.balances.chargeBalancePaise, "0");
      assert.equal(detail.balances.heldDepositPaise, "300000");
      assert.equal(
        detail.refundSources.find((s) => s.paymentId === first._id).refundableDepositPaise,
        "300000",
      );
      // Void requires a reason and a settled ledger.
      await S.post(`/invoices/${invoice._id}/void`, { reason: "Staff" }, 403);
      await A.post(`/invoices/${invoice._id}/void`, {}, 400);
      await A.post(`/invoices/${invoice._id}/void`, { reason: "Wrong document" }, 409);
      const voided = await A.post(`/invoices/${proforma._id}/void`, {
        reason: "Superseded by invoice",
      });
      assert.equal(voided.voidReason, "Superseded by invoice");
      assert.ok(voided.number, "issued number preserved on void");
      assert.ok((await S.get("/invoices")).length > 0, "Staff read invoices");
      await S.get("/payments");

      // ---------------- Cohorts ----------------
      const cohort = {
        name: "Synthetic cohort",
        employer: "Synthetic Employer",
        propertyId: property._id,
        quoteId: q2._id,
        checkIn: D0,
        checkOut: day(21),
        members: 4,
        allowancePaise: "100000",
        funding: "Employer",
      };
      await A.post("/cohorts", { ...cohort, members: [{ name: "A" }] }, 400);
      await A.post("/cohorts", { ...cohort, funding: "Company" }, 400);
      await A.post("/cohorts", { ...cohort, checkOut: D0 }, 400);
      await A.post("/cohorts", { ...cohort, quoteId: q1._id }, 409);
      const c = await S.post("/cohorts", cohort); // Staff manage cohort requests
      assert.equal(c.approval, "Requested");
      assert.equal((await A.patch(`/cohorts/${c._id}`, { members: 6 })).members, 6);
      await S.post(`/cohorts/${c._id}/approve`, {}, 403);
      await S.post(`/cohorts/${c._id}/decline`, {}, 403);
      await A.post(`/cohorts/${c._id}/approve`, {});
      await A.patch(`/cohorts/${c._id}`, { members: 7 }, 409);
      await A.post(`/cohorts/${c._id}/decline`, {}, 409);
      const noQuote = await A.post("/cohorts", { ...cohort, quoteId: undefined });
      await A.post(`/cohorts/${noQuote._id}/approve`, {}, 409);
      assert.equal((await A.post(`/cohorts/${noQuote._id}/decline`, {})).approval, "Declined");

      // ---------------- Settings ----------------
      const settings = { zones: ["North", "South"], hours: { open: "09:00", close: "18:00" } };
      await S.patch("/settings", settings, 403);
      await A.patch("/settings", { ...settings, hours: { open: "18:00", close: "09:00" } }, 400);
      await A.patch("/settings", { ...settings, zones: ["North", "North"] }, 400);
      await A.patch(
        "/settings",
        {
          ...settings,
          finance: { issuer: { entity: "Issuer", verified: true }, paymentVerified: false },
        },
        400,
      );
      await A.patch("/settings", {
        ...settings,
        finance: {
          issuer: { entity: "Synthetic Issuer", verified: false },
          paymentInstruction: "Synthetic instruction",
          paymentVerified: false,
        },
      });
      const kept = await A.patch("/settings", { ...settings, finance: { paymentVerified: true } });
      assert.equal(
        kept.finance.issuer.entity,
        "Synthetic Issuer",
        "omitted nested finance values preserved",
      );
      assert.equal(kept.finance.paymentInstruction, "Synthetic instruction");
      assert.equal((await A.get("/settings")).finance.paymentInstruction, "Synthetic instruction");
      assert.equal(
        (await S.get("/settings")).finance.paymentInstruction,
        undefined,
        "restricted from non-editors",
      );
      assert.equal(kept.finance.paymentVerified, true);
      assert.equal((await S.get("/settings")).zones.length, 2);

      // ---------------- Reports ----------------
      const me = (await A.get("/auth/company/session")).user.id;
      await A.post("/tasks", { title: "Missing fields", priority: "Normal" }, 400);
      await A.post(
        "/tasks",
        { title: "Bad priority", priority: "Urgent", assigneeId: me, dueOn: day(1) },
        400,
      );
      const task = await A.post("/tasks", {
        title: '=HYPERLINK("x")',
        priority: "Normal",
        assigneeId: me,
        dueOn: day(1),
      });
      assert.equal((await A.post(`/tasks/${task._id}/complete`, {})).status, "Done");
      assert.equal((await A.get("/reports/summary")).completedTasks, 1);
      for (const kind of [
        "enquiries",
        "inventory",
        "occupancy",
        "bookings",
        "finance",
        "tasks",
        "cohorts",
      ]) {
        const report = await S.get(`/reports/${kind}?from=${day(-1)}&to=${day(2)}`);
        assert.equal(report.kind, kind);
        const csv = await call(`/reports/${kind}?format=csv`, 200, { cookie: admin });
        assert.match(csv.response.headers.get("content-type"), /^text\/csv/);
        assert.match(
          csv.response.headers.get("content-disposition"),
          new RegExp(`attachment; filename="xplore-${kind}-report`),
        );
      }
      const tasksCsv = (await call("/reports/tasks?format=csv", 200, { cookie: admin })).data;
      assert.match(tasksCsv, /"'=HYPERLINK/);
      assert.equal((await A.get(`/reports/finance?from=${day(-1)}&to=${day(2)}`)).count, 4);
      assert.equal((await A.get(`/reports/tasks?from=${day(5)}&to=${day(6)}`)).count, 0);
      await A.get("/reports/finance?from=2026-02-30", 400);
      await A.get("/reports/__proto__", 404);
      assert.equal((await S.get("/reports/finance")).kind, "finance"); // read-only reports
      await call("/reports/finance", 401);

      // ---------------- Audit and storage ----------------
      const actions = await connection.db.collection("audit_events").distinct("action");
      for (const action of [
        "quote.create",
        "quote.approve",
        "quote.revise",
        "booking.create",
        "booking.extend",
        "booking.cancelled",
        "invoice.issue",
        "invoice.void",
        "payment.collection",
        "payment.refund",
        "payment.credit",
        "rate_rule.approve",
        "cohort.approve",
        "settings.update",
      ])
        assert.ok(actions.includes(action), `missing audit ${action}`);
      const live = await connection.db.listCollections().toArray();
      assert.equal(live.length, 17);
      assert.ok(
        live.every(
          ({ options }) => options?.validator?.$jsonSchema?.additionalProperties === false,
        ),
      );
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await connection.destroy();
    }
  },
);

test(
  "rate replacement and validity on the isolated replica set",
  { skip: process.env.XPLORE_AUTH_INTEGRATION !== "1", timeout: 120_000 },
  async (t) => {
    const uri = "mongodb://127.0.0.1:27018/?replicaSet=xplore-dev";
    const dbName = "xplore_auth_test_" + randomBytes(5).toString("hex");
    // Runs even when the test fails, and only for this run's own database.
    t.after(() => dropTemporaryDatabase(uri, dbName));
    const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB_NAME: dbName, NODE_ENV: "test" };
    const cli = (args, input) =>
      spawnSync(process.execPath, ["dist/auth/local-admin.js", ...args], {
        cwd: new URL("../", import.meta.url),
        env,
        input,
        encoding: "utf8",
        timeout: 15_000,
      });
    const password = secret();
    assert.equal(cli(["provision"]).status, 0);
    assert.equal(
      cli(["bootstrap", "admin@example.test", "Synthetic Admin", "9000000000"], password).status,
      0,
    );
    const connection = await mongoose
      .createConnection(uri, { dbName, autoCreate: false, autoIndex: false })
      .asPromise();
    const origin = "http://localhost:8080";
    const origins = new Set([origin]);
    const server = createServer(
      createApp(
        origins,
        () => {},
        () => false,
        createAuthRouter(() => connection, loadSchemaManifest(), origins),
      ),
    );
    try {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const base = `http://127.0.0.1:${server.address().port}/api/v1`;
      let cookie;
      async function call(path, status, method = "GET", body) {
        const r = await fetch(base + path, {
          method,
          headers: {
            Origin: origin,
            "X-Xplore-CSRF": "1",
            ...(cookie && { Cookie: cookie }),
            ...(body && { "Content-Type": "application/json" }),
          },
          ...(body && { body: JSON.stringify(body) }),
        });
        const text = await r.text();
        assert.equal(r.status, status, `${method} ${path} ${text.slice(0, 200)}`);
        cookie ??= r.headers.get("set-cookie")?.split(";")[0];
        return text ? JSON.parse(text).data : undefined;
      }
      await call("/auth/company/login", 200, "POST", {
        email: "admin@example.test",
        password,
        role: "Super Admin",
      });
      const property = await call("/properties", 200, "POST", {
        publicId: "p",
        name: "P",
        locality: "L",
        roomOptions: [],
        publishedFacts: [],
        photos: [],
        provenance: [],
        state: "Draft",
      });
      const unit = await call("/units", 200, "POST", {
        propertyId: property._id,
        code: "U",
        name: "U",
        roomType: "Room",
        kind: "Room",
        capacity: 1,
      });
      const body = (extra) => ({
        unitId: unit._id,
        from: day(0),
        to: day(60),
        validUntil: day(60),
        kind: "Base",
        nightlyPaise: "1000",
        packages: [],
        depositPaise: "0",
        maintenancePaise: "0",
        foodPaise: "0",
        feesPaise: "0",
        maxDiscountPaise: "0",
        source: "Card v1",
        ...extra,
      });
      const v1 = await call("/rate-rules", 200, "POST", body());
      await call(`/rate-rules/${v1._id}/approve`, 200, "POST", {});
      // Replacement only for an approved, live, same-unit same-kind predecessor.
      await call(
        "/rate-rules",
        409,
        "POST",
        body({ kind: "Seasonal", replacesRateRuleId: v1._id }),
      );
      const v2 = await call(
        "/rate-rules",
        200,
        "POST",
        body({ nightlyPaise: "1200", source: "Card v2", replacesRateRuleId: v1._id }),
      );
      await call(
        "/rate-rules",
        409,
        "POST",
        body({ nightlyPaise: "1300", replacesRateRuleId: v1._id }),
      );
      assert.equal(
        (await call(`/rate-rules/calculate?unitId=${unit._id}&day=${day(5)}&nights=5`, 200))
          .rentPaise,
        "5000",
      );
      await call(`/rate-rules/${v2._id}/approve`, 200, "POST", {});
      assert.equal(
        (await call(`/rate-rules/calculate?unitId=${unit._id}&day=${day(5)}&nights=5`, 200))
          .rentPaise,
        "6000",
      );
      const all = await call(`/rate-rules?unitId=${unit._id}&includeArchived=true`, 200);
      const old = all.find((r) => r._id === v1._id);
      assert.equal(old.archived, true, "historical rule preserved as archived");
      assert.ok(
        old.approvedAt && String(old.nightlyPaise) === "1000",
        "approval and amounts preserved",
      );
      assert.equal((await call(`/rate-rules?unitId=${unit._id}`, 200)).length, 1);
      // Validity: a rule past validUntil no longer prices stays.
      await connection.db
        .collection("rate_rules")
        .updateOne({ _id: new mongoose.Types.ObjectId(v2._id) }, { $set: { validUntil: day(-1) } });
      await call(`/rate-rules/calculate?unitId=${unit._id}&day=${day(5)}&nights=5`, 404);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await connection.destroy();
    }
  },
);
