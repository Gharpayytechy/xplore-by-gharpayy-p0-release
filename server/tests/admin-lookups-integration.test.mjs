// Admin lookups: public property scope, staff listings, owner linking and enquiry search on an isolated, randomly named database on the Xplore replica
// set. Synthetic fixtures live only in that throwaway database; xplore_dev is never touched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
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

test(
  "admin lookups enforce public scope, owner linking, pagination and search",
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
          mobile:
            role === "Manager" ? "9000000003" : role === "Operator" ? "9000000004" : "9000000005",
          role,
          password: initial,
          confirmPassword: initial,
        });
        return Object.assign(as(await login(email, initial)), { id: created.user.id });
      }

      const manager = await staff("Manager", "manager@example.test");
      const operator = await staff("Operator", "operator@example.test");
      const reviewer = await staff("Reviewer", "reviewer@example.test");
      const anon = as(undefined);

      // 1. Public property scope.
      const make = (i, state) =>
        A.post("/properties", {
          publicId: `synthetic-${state.toLowerCase()}-${String(i).padStart(2, "0")}`,
          name: `${state} Home ${String(i).padStart(2, "0")}`,
          locality: "Test",
          roomOptions: ["Room"],
          publishedFacts: [],
          photos: [],
          provenance: [],
          state,
        });
      const published = [];
      for (let i = 0; i < 27; i++) published.push(await make(i, "Published"));
      const draft = await make(0, "Draft");
      const review = await make(0, "Review");
      await connection.db
        .collection("properties")
        .updateOne(
          { _id: new mongoose.Types.ObjectId(published[26]._id) },
          { $set: { archived: true } },
        );

      const p1 = await anon.get("/properties");
      const p2 = await anon.get("/properties?page=2");
      const publicNames = [...p1.properties, ...p2.properties].map((p) => p.name);
      assert.equal(p1.properties.length, 25);
      assert.equal(p1.hasMore, true);
      assert.equal(p2.hasMore, false);
      assert.equal(publicNames.length, 26, "archived Published record is hidden");
      assert.ok(publicNames.every((n) => n.startsWith("Published")));
      await anon.get("/properties?state=Draft", 400);
      await anon.get("/properties?state=Review", 400);
      assert.equal((await anon.get("/properties?state=Published")).properties.length, 25);
      await anon.get("/properties?search=Draft").then((r) => assert.equal(r.properties.length, 0));
      await anon.get(`/properties/${draft._id}`, 404);
      await anon.get(`/properties/${review._id}`, 404);
      // Staff listing needs a company session and properties.view.
      await anon.get("/staff/properties", 401);
      const staffAll = await A.get("/staff/properties?search=home");
      assert.equal(staffAll.properties.length, 25);
      assert.equal(staffAll.hasMore, true);
      const drafts = await reviewer.get("/staff/properties?state=Draft");
      assert.deepEqual(
        drafts.properties.map((p) => p._id),
        [draft._id],
      );
      const resolved = await A.get(`/staff/properties?ids=${draft._id},${published[20]._id}`);
      assert.equal(resolved.properties.length, 2);
      await A.get("/staff/properties?ids=not-an-id", 400);
      await A.get("/staff/properties?state=Archived", 400);

      // 2. Owner linking.
      const ownerUser = async (email, mobile) =>
        (
          await A.post("/staff/users", {
            email,
            displayName: `Owner ${email}`,
            mobile,
            password: "Synthetic-owner-password",
            confirmPassword: "Synthetic-owner-password",
            role: "Property Owner",
          })
        ).user;
      const owner = await ownerUser("owner.one@example.test", "9000000011");
      const other = await ownerUser("owner.two@example.test", "9000000012");
      const inactive = await ownerUser("owner.gone@example.test", "9000000013");
      await connection.db
        .collection("users")
        .updateOne(
          { _id: new mongoose.Types.ObjectId(inactive.id) },
          { $set: { status: "Inactive" } },
        );
      const candidates = await A.get("/ownerships/owner-candidates?search=owner");
      assert.deepEqual(candidates.owners.map((o) => o.email).sort(), [
        "owner.one@example.test",
        "owner.two@example.test",
      ]);
      assert.equal(
        (await A.get(`/ownerships/owner-candidates?ids=${other.id}`)).owners[0].id,
        other.id,
      );
      await operator.get("/ownerships/owner-candidates", 403);
      await reviewer.get("/ownerships/owner-candidates", 403);

      const ownership = await A.post("/ownerships", {
        propertyId: published[0]._id,
        onboardingAlias: "Synthetic owner",
      });
      const id = ownership._id;
      await A.post(`/ownerships/${id}/checks`, {
        agreement: true,
        identity: true,
        photos: true,
        terms: true,
      });
      await A.post(`/ownerships/${id}/grant`, {}, 400); // no owner linked yet
      await operator.post(`/ownerships/${id}/link`, { ownerUserId: owner.id }, 403);
      await reviewer.post(`/ownerships/${id}/link`, { ownerUserId: owner.id }, 403);
      await A.post(`/ownerships/${id}/link`, { ownerUserId: manager.id }, 400); // not an owner
      await A.post(`/ownerships/${id}/link`, { ownerUserId: inactive.id }, 400);
      await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id, extra: 1 }, 400);
      await A.post(`/ownerships/000000000000000000000000/link`, { ownerUserId: owner.id }, 404);
      const linked = await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id });
      assert.equal(linked.ownerUserId, owner.id);
      const relinked = await manager.post(`/ownerships/${id}/link`, { ownerUserId: other.id });
      assert.equal(relinked.ownerUserId, other.id);
      const granted = await A.post(`/ownerships/${id}/grant`, {});
      assert.equal(granted.accessStatus, "Active");
      await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id }, 409);
      await A.post(`/ownerships/${id}/unlink`, {}, 409);
      await A.post(`/ownerships/${id}/revoke`, {});
      const unlinked = await A.post(`/ownerships/${id}/unlink`, {});
      assert.equal(unlinked.ownerUserId, undefined);
      await A.post(`/ownerships/${id}/unlink`, {}, 409);
      // A linked owner deactivated before grant blocks the grant.
      await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id });
      await connection.db
        .collection("users")
        .updateOne(
          { _id: new mongoose.Types.ObjectId(owner.id) },
          { $set: { status: "Inactive" } },
        );
      await A.post(`/ownerships/${id}/grant`, {}, 400);
      const audits = await connection.db
        .collection("audit_events")
        .countDocuments({ action: { $in: ["ownership.link", "ownership.unlink"] } });
      assert.equal(audits, 4);

      // 4. Enquiry search across pages, with filters and role scope.
      const docs = [];
      for (let i = 0; i < 30; i++)
        docs.push({
          kind: i % 2 ? "Stay" : "Corporate",
          channel: "Staff",
          alias: `Riverside guest ${String(i).padStart(2, "0")}`,
          stage: i < 28 ? "New" : "Lost",
          ...(i < 3 && { assigneeId: new mongoose.Types.ObjectId(operator.id) }),
          ...(i === 4 && { campaign: "Concierge" }),
          consent: { state: "Recorded" },
          archived: false,
          revision: 1,
          createdAt: new Date(Date.now() - i * 1000),
          updatedAt: new Date(),
        });
      docs.push({ ...docs[0], alias: "Hilltop guest", assigneeId: undefined });
      delete docs[30].assigneeId;
      docs.push({ ...docs[1], alias: "Riverside archived", archived: true });
      await connection.db.collection("enquiries").insertMany(docs);
      // Sensitive alias is neither returned nor searchable.
      assert.equal((await A.get("/staff/enquiries?search=riverside")).enquiries.length, 0);
      const s1 = await A.get("/staff/enquiries?search=corporate");
      assert.equal(s1.enquiries.length, 16);
      assert.ok(s1.enquiries.every((e) => e.kind === "Corporate" && e.alias === undefined));
      const all1 = await A.get("/staff/enquiries?search=staff");
      const all2 = await A.get("/staff/enquiries?search=staff&page=2");
      assert.equal(all1.enquiries.length, 25);
      assert.equal(all1.hasMore, true);
      assert.equal(all2.enquiries.length, 6, "31 live records; the archived one is excluded");
      assert.equal(all2.hasMore, false);
      const ids = new Set([...all1.enquiries, ...all2.enquiries].map((e) => e._id));
      assert.equal(ids.size, 31, "pages do not overlap");
      assert.equal((await A.get("/staff/enquiries?search=concierge")).enquiries.length, 1);
      const byId = all2.enquiries[0]._id;
      assert.equal((await A.get(`/staff/enquiries?search=${byId}`)).enquiries[0]._id, byId);
      assert.equal((await A.get("/staff/enquiries?search=staff&stage=Lost")).enquiries.length, 2);
      assert.equal((await A.get("/staff/enquiries?search=lost")).enquiries.length, 2);
      assert.equal(
        (await A.get("/staff/enquiries?search=staff&kind=Stay&page=1")).enquiries.length,
        15,
      );
      assert.equal((await A.get("/staff/enquiries?search=st(")).enquiries.length, 0, "escaped");
      const scoped = await operator.get("/staff/enquiries?search=staff");
      assert.equal(scoped.enquiries.length, 3, "operator only sees assigned records");
      const forced = await operator.get(`/staff/enquiries?search=staff&assigneeId=${manager.id}`);
      assert.equal(forced.enquiries.length, 3, "operator scope overrides assignee filter");
      assert.equal((await operator.get(`/staff/enquiries?search=${byId}`)).enquiries.length, 0);
      const redacted = await reviewer.get("/staff/enquiries?search=staff");
      assert.equal(redacted.enquiries.length, 25);
      assert.ok(
        redacted.enquiries.every((e) => e.contact === undefined && e.preferences === undefined),
      );
      await A.get(`/staff/enquiries?search=${"x".repeat(81)}`, 400);
      // An empty alias is refused instead of erasing the stored value.
      await A.patch(`/staff/enquiries/${byId}`, { alias: " " }, 400);
      const kept = await connection.db
        .collection("enquiries")
        .findOne({ _id: new mongoose.Types.ObjectId(byId) });
      assert.ok(kept.alias.length > 0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
      await connection.destroy();
    }
  },
);
