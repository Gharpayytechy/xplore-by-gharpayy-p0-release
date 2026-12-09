// Admin lookups: public property scope, staff listings, owner linking and enquiry search on an isolated, randomly named database on the Xplore replica
// set. Synthetic fixtures live only in that throwaway database; xplore_dev is never touched.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { filePropertyMediaStorage } from "../dist/property/media.js";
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
    const mediaRoot = await mkdtemp(join(tmpdir(), "xplore-property-media-test-"));
    t.after(() => rm(mediaRoot, { recursive: true, force: true }));
    const server = createServer(
      createApp(
        origins,
        () => {},
        () => false,
        createAuthRouter(
          () => connection,
          loadSchemaManifest(),
          origins,
          filePropertyMediaStorage(mediaRoot),
        ),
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
        return Object.assign(as(await login(email, initial)), { id: created.user.id });
      }

      const S = await staff("Staff", "staff@example.test");
      const S2 = await staff("Staff", "staff2@example.test");
      const anon = as(undefined);

      // 1. Public property scope.
      const payload = (name) => ({
        name,
        locality: "Test",
        roomOptions: ["Room"],
        sourceUrl: "https://www.gharpayy.com/test",
        retrievedOn: "2026-01-01",
      });
      const make = async (i, state) => {
        const name = `${state} Home ${String(i).padStart(2, "0")}`;
        const draft = await S.post("/properties", payload(name));
        assert.equal(draft.state, "Draft");
        if (state === "Draft") return draft;
        const review = await S.post(`/properties/${draft._id}/review`, {
          revision: draft.revision,
        });
        if (state === "Review") return review;
        return A.post(`/properties/${draft._id}/publish`, { revision: review.revision });
      };
      const published = [];
      for (let i = 0; i < 27; i++) published.push(await make(i, "Published"));
      const draft = await make(0, "Draft");
      const review = await make(0, "Review");
      await A.post(`/properties/${published[26]._id}/archive`, {
        revision: published[26].revision,
      });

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
      const drafts = await S.get("/staff/properties?state=Draft");
      assert.deepEqual(
        drafts.properties.map((p) => p._id),
        [draft._id],
      );
      // Staff create, edit and review properties; publishing and archiving are Super Admin only.
      await S.post(`/properties/${review._id}/publish`, {}, 403);
      await S.post(`/properties/${draft._id}/archive`, {}, 403);
      await S.post(`/units/${draft._id}/archive`, {}, 403);
      await S.post("/properties", {}, 400); // allowed to create (body invalid here)
      assert.equal(
        (await A.get(`/staff/properties?ids=${review._id}`)).properties[0].state,
        "Review",
        "refused publish changed nothing",
      );
      const resolved = await A.get(`/staff/properties?ids=${draft._id},${published[20]._id}`);
      assert.equal(resolved.properties.length, 2);
      await A.get("/staff/properties?ids=not-an-id", 400);
      await A.get("/staff/properties?state=Archived", 400);

      // Property mutations, media and revision checks use the same normal entry points.
      await S.post("/properties", { ...payload("Bypass"), state: "Published" }, 400);
      await S.post("/properties", { ...payload("Bypass"), publicId: "manual" }, 400);
      const first = await S.post("/properties", payload("Duplicate Name"));
      const second = await S.post("/properties", payload("Duplicate Name"));
      assert.equal(first.publicId, "duplicate-name");
      assert.notEqual(second.publicId, first.publicId);
      const endpoint = `/properties/${first._id}`;
      await S.patch(endpoint, { revision: first.revision, state: "Published" }, 400);
      await A.post(`${endpoint}/publish`, { revision: first.revision }, 409);
      await S.patch(
        endpoint,
        { revision: first.revision, photos: [{ assetKey: "another/photo-1", alt: "Borrowed" }] },
        400,
      );
      const race = await Promise.all(
        ["Edit A", "Edit B"].map((name) =>
          raw(endpoint, {
            method: "PATCH",
            cookie: admin,
            body: { revision: first.revision, name },
          }),
        ),
      );
      assert.deepEqual(race.map((response) => response.status).sort(), [200, 409]);
      const latest = (await S.get(`/staff/properties?ids=${first._id}`)).properties[0];
      const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "red" } })
        .png()
        .toBuffer();
      const upload = (body, mime = "image/png", cookie = admin) =>
        fetch(`${base}/staff/properties/${first._id}/photos`, {
          method: "POST",
          body,
          headers: { Cookie: cookie, Origin: origin, "X-Xplore-CSRF": "1", "Content-Type": mime },
        });
      assert.equal((await upload(Buffer.from("invalid image"))).status, 400);
      assert.equal((await upload(png, "image/jpeg")).status, 400);
      const wide = await sharp({
        create: { width: 8001, height: 1, channels: 3, background: "red" },
      })
        .png()
        .toBuffer();
      assert.equal((await upload(wide)).status, 400);
      assert.equal((await upload(Buffer.alloc(6 * 1024 * 1024 + 1))).status, 413);
      const sendPhoto = async () => {
        const uploaded = await upload(png);
        assert.equal(uploaded.status, 200, await uploaded.clone().text());
        return (await uploaded.json()).data.assetKey;
      };
      const keyA = await sendPhoto();
      await S.patch(
        endpoint,
        {
          revision: latest.revision,
          photos: [{ assetKey: keyA, alt: "Different uploader", rightsConfirmed: true }],
        },
        400,
      );
      const keyB = await sendPhoto();
      const staffMedia = `/staff/properties/${first._id}/photos/${keyA}`;
      const publicMedia = `/catalogue/${first.publicId}/media/${keyA}`;
      await anon.get(staffMedia, 401);
      const preview = await raw(staffMedia, { cookie: admin });
      assert.equal(preview.status, 200);
      assert.equal(
        (await sharp(Buffer.from(await preview.arrayBuffer())).metadata()).format,
        "webp",
      );
      await anon.get(publicMedia, 404);
      const gallery = [keyB, keyA].map((assetKey, index) => ({
        assetKey,
        alt: `Image ${index}`,
        rightsConfirmed: true,
      }));
      const saved = await A.patch(endpoint, {
        revision: latest.revision,
        photos: gallery,
        amenityNotes: "Synthetic amenity",
        monthlyBand: { minPaise: 105050, maxPaise: 120000 },
      });
      assert.equal(saved.photos[0].assetKey, keyB);
      assert.equal(saved.photos[0].sourceUrl, undefined);
      const removed = await S.patch(endpoint, { revision: saved.revision, photos: [gallery[1]] });
      assert.deepEqual(
        removed.photos.map((photo) => photo.assetKey),
        [keyA],
      );
      const submitted = await S.post(`${endpoint}/review`, { revision: removed.revision });
      await S.patch(endpoint, { revision: submitted.revision, name: "Bypass" }, 409);
      await A.post(`${endpoint}/publish`, { revision: submitted.revision }, 400);
      const approved = await A.post(`${endpoint}/publish`, {
        revision: submitted.revision,
        approveUploadedPhotos: true,
      });
      const customerProperty = await anon.get(`/catalogue/${first.publicId}`);
      assert.deepEqual(customerProperty.photos, [
        { origin: "uploaded", assetKey: keyA, alt: "Image 1" },
      ]);
      assert.equal(customerProperty._id, undefined);
      assert.equal(customerProperty.revision, undefined);
      assert.equal(customerProperty.provenance, undefined);
      assert.equal(customerProperty.monthlyBand.minPaise, "105050");
      assert.equal((await raw(publicMedia)).status, 200);
      await S.patch(endpoint, { revision: approved.revision, name: "Bypass" }, 409);
      await S.post(`${endpoint}/return-to-draft`, { revision: approved.revision }, 403);
      const unit = await S.post("/units", {
        propertyId: first._id,
        code: "D1",
        name: "Dependency",
        roomType: "Room",
        kind: "Room",
        capacity: 1,
      });
      const active = (await A.get(`/staff/properties?ids=${first._id}`)).properties[0];
      await A.post(`${endpoint}/archive`, { revision: active.revision }, 409);
      await A.post(`/units/${unit._id}/archive`, {});
      const returned = await A.post(`${endpoint}/return-to-draft`, { revision: active.revision });
      await anon.get(publicMedia, 404);
      await anon.get(`/catalogue/${first.publicId}`, 404);
      await A.post(`${endpoint}/archive`, { revision: returned.revision });
      const actions = await connection.db.collection("audit_events").distinct("action", {
        entityType: "properties",
        entityId: new mongoose.Types.ObjectId(first._id),
      });
      for (const action of ["create", "edit", "review", "publish", "return-to-draft", "archive"]) {
        assert.ok(actions.includes(`property.${action}`), `missing audit event for ${action}`);
      }

      const archiveRace = await A.post("/properties", payload("Archive race"));
      const dependencyRace = await Promise.all([
        raw(`/properties/${archiveRace._id}/archive`, {
          method: "POST",
          cookie: admin,
          body: { revision: archiveRace.revision },
        }),
        raw("/units", {
          method: "POST",
          cookie: admin,
          body: {
            propertyId: archiveRace._id,
            code: "RACE",
            name: "Race unit",
            roomType: "Room",
            kind: "Room",
            capacity: 1,
          },
        }),
      ]);
      assert.deepEqual(dependencyRace.map((response) => response.status).sort(), [200, 409]);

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
      // Staff handle ownership onboarding and linking; granting and revoking access is not theirs.
      assert.ok((await S.get("/ownerships/owner-candidates")).owners.length >= 2);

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
      await A.post(`/ownerships/${id}/link`, { ownerUserId: S.id }, 400); // not an owner
      await A.post(`/ownerships/${id}/link`, { ownerUserId: inactive.id }, 400);
      await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id, extra: 1 }, 400);
      await A.post(`/ownerships/000000000000000000000000/link`, { ownerUserId: owner.id }, 404);
      const linked = await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id });
      assert.equal(linked.ownerUserId, owner.id);
      const relinked = await S2.post(`/ownerships/${id}/link`, { ownerUserId: other.id });
      assert.equal(relinked.ownerUserId, other.id);
      await S.post(`/ownerships/${id}/grant`, {}, 403);
      // Ownership edits are audited in the same transaction.
      const edited = await S.patch(`/ownerships/${id}`, { onboardingContact: "Front desk" });
      assert.ok(edited.revision > relinked.revision);
      assert.equal(
        (
          await connection.db
            .collection("property_ownerships")
            .findOne({ _id: new mongoose.Types.ObjectId(id) })
        ).onboardingContact,
        "Front desk",
      );
      await S.patch("/ownerships/not-an-id", { onboardingContact: "x" }, 404);
      assert.equal(
        await connection.db.collection("audit_events").countDocuments({
          action: "ownership.update",
          entityId: new mongoose.Types.ObjectId(id),
        }),
        1,
      );
      const granted = await A.post(`/ownerships/${id}/grant`, {});
      assert.equal(granted.accessStatus, "Active");
      await A.post(`/ownerships/${id}/link`, { ownerUserId: owner.id }, 409);
      await A.post(`/ownerships/${id}/unlink`, {}, 409);
      await S.post(`/ownerships/${id}/revoke`, {}, 403);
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
          ...(i < 3 && { assigneeId: new mongoose.Types.ObjectId(S.id) }),
          ...(i === 4 && { campaign: "Concierge" }),
          ...(i === 6 && { contact: { name: "Asha Mehta", phoneE164: "+919812345678" } }),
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
      // D3: Super Admin and Staff see and search guest names and numbers; the dedupe key and
      // digests stay hidden. Live records only: the archived alias is excluded.
      const river = await A.get("/staff/enquiries?search=riverside");
      assert.equal(
        river.enquiries.length +
          (await A.get("/staff/enquiries?search=riverside&page=2")).enquiries.length,
        30,
      );
      for (const actor of [A, S, S2]) {
        const [asha] = (await actor.get("/staff/enquiries?search=asha")).enquiries;
        assert.equal(asha.contact.name, "Asha Mehta");
        assert.equal(asha.contact.phoneE164, "+919812345678");
        assert.equal(asha.alias, "Riverside guest 06");
        assert.equal(asha.dedupeKey, undefined);
        assert.equal(asha.intakeKeyDigest, undefined);
        assert.equal((await actor.get("/staff/enquiries?search=9812345678")).enquiries.length, 1);
        const one = await actor.get(`/staff/enquiries/${asha._id}`);
        assert.equal(one.contact.name, "Asha Mehta");
        assert.equal(one.dedupeKey, undefined);
      }
      const s1 = await A.get("/staff/enquiries?search=corporate");
      assert.equal(s1.enquiries.length, 16);
      assert.ok(s1.enquiries.every((e) => e.kind === "Corporate" && e.alias));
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
      // D2: every Staff account sees and manages all enquiries, not only assigned ones.
      const everyone = await S2.get("/staff/enquiries?search=staff");
      assert.equal(everyone.enquiries.length, 25);
      assert.equal(everyone.hasMore, true);
      const mine = await S2.get(`/staff/enquiries?search=staff&assigneeId=${S.id}`);
      assert.equal(mine.enquiries.length, 3, "assignee filter works for Staff");
      assert.equal((await S2.get(`/staff/enquiries?search=${byId}`)).enquiries[0]._id, byId);
      const reassigned = await S2.patch(`/staff/enquiries/${byId}`, { assigneeId: S2.id });
      assert.equal(reassigned.assigneeId, S2.id);
      await S2.patch(`/staff/enquiries/${byId}`, { assigneeId: owner.id }, 400); // not company
      await S2.patch(`/staff/enquiries/${byId}`, { assigneeId: "0".repeat(24) }, 400);
      // Assignee directory: names only, searchable and resolvable by id, for Staff too.
      const dir = await S.get("/staff/directory?search=synthetic staff");
      assert.deepEqual(dir.people.map((p) => p.id).sort(), [S.id, S2.id].sort());
      assert.ok(dir.people.every((p) => Object.keys(p).sort().join() === "active,displayName,id"));
      const byIds = await S.get(`/staff/directory?ids=${S2.id},${owner.id}`);
      assert.deepEqual(
        byIds.people.map((p) => p.id),
        [S2.id],
        "owners are not listed",
      );
      await S.get("/staff/directory?ids=bad", 400);
      await anon.get("/staff/directory", 401);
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
