import { Router, type Request, type Response } from "express";
import type { ClientSession, Connection } from "mongoose";
import { z } from "zod";
import { HttpError, sendData } from "../http/responses.ts";
import type { SchemaManifest } from "../database/schema-manifest.ts";
import {
  authenticated,
  principal,
  requireAuthentication,
  requirePermission,
} from "./middleware.ts";
import {
  canUsePortal,
  hasPermission,
  managedRoles,
  permissionsFor,
  type Permission,
} from "./policy.ts";
import { assertAuthStorage } from "./storage.ts";
import { authModels, type Portal, type Purpose, type Session, type User } from "./models.ts";
import { propertyModels } from "../property/models.ts";
import {
  day,
  details,
  digest,
  email,
  hashPassword,
  password,
  secret,
  verifyPassword,
} from "./security.ts";

const portalInput = z.enum(["external", "company"]);
const managedRole = z.enum(managedRoles);
const accountActions = ["reset", "activate", "deactivate", "revoke"] as const;
const statusInput = z.enum(["Active", "Inactive", "Pending"]);
const idInput = z.string().regex(/^[a-f0-9]{24}$/i);
const confirmed = z
  .strictObject({ ...details, password, confirmPassword: password })
  .refine((value) => value.password === value.confirmPassword);
const loginInput = z.strictObject({ email, password: z.string().min(1).max(128) });
const changeInput = z
  .strictObject({
    currentPassword: z.string().min(1).max(128).optional(),
    password,
    confirmPassword: password,
  })
  .refine(
    (value) => value.password === value.confirmPassword && value.password !== value.currentPassword,
  );
const createInput = z.strictObject({ ...details, role: managedRole });
const editInput = z.strictObject({ ...details, role: managedRole }).partial();
const routePaths = [
  "/auth/register",
  "/auth/:portal/login",
  "/auth/:portal/session",
  "/auth/:portal/logout",
  "/auth/:portal/password",
  "/staff/users",
  "/staff/users/:id",
  "/staff/users/:id/:action",
  "/properties",
  "/properties/:id",
  "/properties/:id/:action",
  "/units",
];

function input<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError("INVALID_BODY");
  return result.data;
}
function publicUser(user: User) {
  return {
    id: user._id.toString(),
    displayName: user.displayName,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    status: user.status,
    emailVerified: user.emailVerified,
  };
}
function cookieName(portal: Portal) {
  return `xplore_${portal.toLowerCase()}`;
}
function cookieToken(req: Request, portal: Portal) {
  const prefix = cookieName(portal) + "=";
  const token = req.headers.cookie
    ?.split(";")
    .map((piece) => piece.trim())
    .find((piece) => piece.startsWith(prefix))
    ?.slice(prefix.length);
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new HttpError("AUTH_REQUIRED");
  return digest(token);
}
function cookieOptions(portal: Portal) {
  return {
    httpOnly: true,
    secure: process.env["NODE_ENV"] === "production",
    sameSite: "strict" as const,
    path: "/api/v1",
    maxAge: portal === "External" ? 7 * day : day,
  };
}
function setCookie(
  res: Response,
  portal: Portal,
  { token, expiresAt }: { token: string; expiresAt: Date },
) {
  res.cookie(cookieName(portal), token, {
    ...cookieOptions(portal),
    maxAge: expiresAt.getTime() - Date.now(),
  });
}
function routePortal(req: Request): Portal {
  return input(portalInput, req.params["portal"]) === "company" ? "Company" : "External";
}
function rethrowDuplicate(error: unknown): never {
  if (error && typeof error === "object" && "code" in error && error.code === 11000) {
    throw new HttpError("CONFLICT");
  }
  throw error;
}

export function createAuthRouter(
  getConnection: () => Connection | undefined,
  manifest: SchemaManifest,
  origins: ReadonlySet<string>,
) {
  const router = Router();
  const loopbackOrigins = new Set(
    [...origins].filter((origin) => {
      const parsed = new URL(origin);
      return (
        parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
      );
    }),
  );
  const attempts = new Map<string, { until: number; count: number }>();
  let dummyHash: Promise<string> | undefined;
  const registries = new WeakMap<
    Connection,
    ReturnType<typeof authModels> & ReturnType<typeof propertyModels>
  >();

  async function database() {
    const connection = getConnection();
    if (!connection || connection.readyState !== 1 || !connection.db)
      throw new HttpError("SERVICE_UNAVAILABLE");
    try {
      await assertAuthStorage(connection.db, manifest);
    } catch {
      throw new HttpError("SERVICE_UNAVAILABLE");
    }
    let models = registries.get(connection);
    if (!models) {
      models = { ...authModels(connection, manifest), ...propertyModels(connection, manifest) };
      registries.set(connection, models);
    }
    return { connection, ...models };
  }
  type Database = Awaited<ReturnType<typeof database>>;

  router.use(["/auth", "/staff", "/properties", "/units", "/ownerships"], (req, _res, next) => {
    // Production stays closed until real email verification and deployment controls exist.
    if (process.env["NODE_ENV"] === "production") throw new HttpError("SERVICE_UNAVAILABLE");
    if (
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
      !["localhost", "127.0.0.1", "[::1]"].includes(req.hostname)
    )
      throw new HttpError("FORBIDDEN");
    const origin = req.get("origin");
    if (
      (origin && !loopbackOrigins.has(origin)) ||
      (!["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        (!origin || req.get("X-Xplore-CSRF") !== "1"))
    )
      throw new HttpError("FORBIDDEN");
    next();
  });
  router.options(routePaths, (_req, res) => res.status(204).end());

  function limit(req: Request, res: Response) {
    const now = Date.now();
    for (const [key, record] of attempts) if (record.until <= now) attempts.delete(key);
    const key = req.ip ?? "unknown";
    const record = attempts.get(key) ?? { until: now + 15 * 60_000, count: 0 };
    if (record.count >= 20 || (!attempts.has(key) && attempts.size >= 2_000)) {
      res.set("Retry-After", String(Math.ceil((record.until - now) / 1000)));
      throw new HttpError("RATE_LIMITED");
    }
    record.count++;
    attempts.set(key, record);
  }

  async function audit(
    db: Database,
    tx: ClientSession,
    res: Response,
    action: string,
    actor?: User,
    target?: User,
    fields?: string[],
  ) {
    await db.audit_events.create(
      [
        {
          requestId: res.locals.requestId,
          action,
          outcome: "Succeeded",
          ...(actor && { actorUserId: actor._id }),
          ...(target && { entityType: "users", entityId: target._id }),
          ...(fields && { change: { fields } }),
        },
      ],
      { session: tx },
    );
  }
  async function createSession(
    db: Database,
    tx: ClientSession,
    user: User,
    portal: Portal,
    purpose: Purpose,
  ) {
    const token = secret();
    const expiresAt = new Date(
      Date.now() +
        (purpose === "PasswordChange" ? 10 * 60_000 : portal === "External" ? 7 * day : day),
    );
    await db.sessions.create(
      [
        {
          userId: user._id,
          tokenDigest: digest(token),
          portal,
          purpose,
          expiresAt,
          idleExpiresAt: expiresAt,
        },
      ],
      { session: tx },
    );
    return { token, expiresAt };
  }
  function sessionFilter(req: Request, portal: Portal) {
    const now = new Date();
    return {
      tokenDigest: cookieToken(req, portal),
      portal,
      revokedAt: { $exists: false },
      expiresAt: { $gt: now },
      idleExpiresAt: { $gt: now },
    };
  }
  async function current(
    db: Database,
    filter: ReturnType<typeof sessionFilter>,
    tx?: ClientSession,
  ) {
    const session = await db.sessions
      .findOne(filter)
      .session(tx ?? null)
      .lean<Session>();
    if (!session) throw new HttpError("AUTH_REQUIRED");
    const user = await db.users
      .findOne({
        _id: session.userId,
        status: "Active",
        role: { $in: manifest.portals[filter.portal].roles },
        credentialState: session.purpose === "Full" ? "Permanent" : "ChangePending",
      })
      .select("+email +mobile")
      .session(tx ?? null)
      .lean<User>();
    if (!user) throw new HttpError("AUTH_REQUIRED");
    return { user, session };
  }
  async function lock(db: Database, tx: ClientSession, user: User) {
    const result = await db.users.updateOne(
      { _id: user._id, revision: user.revision, status: "Active" },
      { $inc: { revision: 1 } },
      { session: tx },
    );
    if (!result.matchedCount) throw new HttpError("AUTH_REQUIRED");
  }
  async function revoke(
    db: Database,
    tx: ClientSession,
    userId: User["_id"],
    only?: Session["_id"],
  ) {
    await db.sessions.updateMany(
      { userId, ...(only && { _id: only }), revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() }, $inc: { revision: 1 } },
      { session: tx },
    );
  }
  async function resolve(req: Request, portal: Portal) {
    const filter = sessionFilter(req, portal);
    return current(await database(), filter);
  }
  const authenticatePortal = requireAuthentication(routePortal, resolve);
  const authenticateCompany = requireAuthentication("Company", resolve);
  async function auditDenial(res: Response, user: User, fields: string[]) {
    try {
      const db = await database();
      await db.audit_events.create({
        requestId: res.locals.requestId,
        actorUserId: user._id,
        action: "authorization.denied",
        outcome: "Denied",
        ...(fields.length && { change: { fields } }),
      });
    } catch {
      console.warn("Authorization audit unavailable", res.locals.requestId);
    }
  }
  const permit = (permission: Permission) =>
    requirePermission(permission, (res, auth, fields) => auditDenial(res, auth.user, fields));

  async function managedTarget(
    db: Database,
    tx: ClientSession,
    res: Response,
    actor: User,
    id: string,
    permission: Permission,
  ) {
    const target = await db.users.findById(id).select("+email +mobile").session(tx).lean<User>();
    if (!target) throw new HttpError("NOT_FOUND");
    if (!managedRoles.some((role) => role === target.role)) {
      await auditDenial(res, actor, [permission]);
      throw new HttpError("FORBIDDEN");
    }
    return target;
  }

  async function authorizeWrite(
    db: Database,
    req: Request,
    tx: ClientSession,
    permission: Permission,
  ) {
    const auth = await current(db, sessionFilter(req, "Company"), tx);
    if (!hasPermission(principal(auth), permission)) throw new HttpError("FORBIDDEN");
    await lock(db, tx, auth.user);
    return auth.user;
  }

  router.post("/auth/register", async (req, res) => {
    limit(req, res);
    const { displayName, email, mobile, password } = input(confirmed, req.body);
    const passwordHash = await hashPassword(password);
    const db = await database();
    try {
      await db.connection.transaction(async (tx) => {
        const [user] = await db.users.create(
          [
            {
              displayName,
              email,
              mobile,
              passwordHash,
              emailVerified: false,
              role: "Customer",
              status: "Active",
              credentialState: "Permanent",
              passwordChangedAt: new Date(),
            },
          ],
          { session: tx },
        );
        await audit(db, tx, res, "customer.register", undefined, user as unknown as User);
      });
    } catch (error) {
      rethrowDuplicate(error);
    }
    sendData(res, { registered: true });
  });

  router.post("/auth/:portal/login", async (req, res) => {
    limit(req, res);
    const portal = routePortal(req);
    const { email, password } = input(loginInput, req.body);
    const db = await database();
    const user = await db.users
      .findOne({ email })
      .select("+email +mobile +passwordHash")
      .lean<User>();
    const encoded = user?.passwordHash ?? (await (dummyHash ??= hashPassword(secret())));
    const valid = await verifyPassword(encoded, password);
    const temporary = user?.credentialState === "Temporary";
    if (
      !valid ||
      !user?.passwordHash ||
      user.status !== "Active" ||
      !canUsePortal(user.role, portal) ||
      (temporary
        ? !(user.temporaryPasswordExpiresAt && user.temporaryPasswordExpiresAt > new Date())
        : user.credentialState !== "Permanent")
    ) {
      await db.audit_events.create({
        requestId: res.locals.requestId,
        action: "session.login",
        outcome: "Denied",
      });
      throw new HttpError("AUTH_REQUIRED");
    }

    const result = await db.connection.transaction(async (tx) => {
      await lock(db, tx, user);
      if (temporary) {
        const update = await db.users.updateOne(
          {
            _id: user._id,
            credentialState: "Temporary",
            temporaryPasswordExpiresAt: { $gt: new Date() },
          },
          {
            $set: { credentialState: "ChangePending" },
            $unset: { passwordHash: "", temporaryPasswordExpiresAt: "" },
          },
          { session: tx },
        );
        if (!update.matchedCount) throw new HttpError("AUTH_REQUIRED");
      }
      const session = await createSession(
        db,
        tx,
        user,
        portal,
        temporary ? "PasswordChange" : "Full",
      );
      await audit(db, tx, res, temporary ? "credential.consume" : "session.login", user, user);
      return session;
    });
    setCookie(res, portal, result);
    sendData(res, { user: publicUser(user), mustChangePassword: temporary });
  });

  router.get("/auth/:portal/session", authenticatePortal, (_req, res) => {
    const { user, session } = authenticated(res);
    sendData(res, {
      user: publicUser(user),
      mustChangePassword: session.purpose === "PasswordChange",
      permissions: permissionsFor(user.role, session.portal, session.purpose),
    });
  });

  router.post("/auth/:portal/logout", authenticatePortal, async (req, res) => {
    const portal = routePortal(req);
    const db = await database();
    await db.connection.transaction(async (tx) => {
      const { user, session } = await current(db, sessionFilter(req, portal), tx);
      await lock(db, tx, user);
      // A restricted session can be logged out; credential recovery then needs an authorized reset.
      await revoke(db, tx, user._id, session._id);
      await audit(db, tx, res, "session.logout", user, user);
    });
    const { maxAge: _maxAge, ...options } = cookieOptions(portal);
    res.clearCookie(cookieName(portal), options);
    res.status(204).end();
  });

  router.post("/auth/:portal/password", authenticatePortal, async (req, res) => {
    limit(req, res);
    const portal = routePortal(req);
    const db = await database();
    const { currentPassword, password } = input(changeInput, req.body);
    const initial = authenticated(res);
    if (initial.session.purpose === "Full") {
      if (!hasPermission(principal(initial), "credentials.change") || !currentPassword) {
        await auditDenial(res, initial.user, ["credentials.change"]);
        throw new HttpError("FORBIDDEN");
      }
      const user = await db.users
        .findOne({ _id: initial.user._id, revision: initial.user.revision })
        .select("+passwordHash")
        .lean<User>();
      if (!user?.passwordHash || !(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new HttpError("AUTH_REQUIRED");
      }
    }
    const passwordHash = await hashPassword(password);
    const result = await db.connection.transaction(async (tx) => {
      const { user, session } = await current(db, sessionFilter(req, portal), tx);
      if (user.revision !== initial.user.revision || !session._id.equals(initial.session._id)) {
        throw new HttpError("AUTH_REQUIRED");
      }
      await lock(db, tx, user);
      await db.users.updateOne(
        { _id: user._id },
        {
          $set: { credentialState: "Permanent", passwordHash, passwordChangedAt: new Date() },
        },
        { session: tx },
      );
      await revoke(db, tx, user._id);
      await audit(db, tx, res, "credential.change", user, user);
      return createSession(db, tx, user, portal, "Full");
    });
    setCookie(res, portal, result);
    sendData(res, { changed: true });
  });

  router.get("/staff/users", authenticateCompany, permit("accounts.list"), async (req, res) => {
    const db = await database();
    const query = input(
      z.strictObject({
        role: managedRole.optional(),
        status: statusInput.optional(),
        search: z.string().trim().max(100).optional(),
        page: z.coerce.number().int().min(1).max(1000).default(1),
      }),
      req.query,
    );
    const pattern =
      query.search && new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const users = await db.users
      .find({
        role: query.role ?? { $in: managedRoles },
        ...(query.status && { status: query.status }),
        ...(pattern && { $or: [{ email: pattern }, { displayName: pattern }] }),
      })
      .select("+email +mobile")
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean<User[]>();
    sendData(res, { users: users.slice(0, 25).map(publicUser), hasMore: users.length > 25 });
  });

  router.post("/staff/users", authenticateCompany, permit("accounts.create"), async (req, res) => {
    const db = await database();
    const payload = input(createInput, req.body);
    const temporaryPassword = secret();
    const passwordHash = await hashPassword(temporaryPassword);
    try {
      const user = await db.connection.transaction(async (tx) => {
        const actor = await authorizeWrite(db, req, tx, "accounts.create");
        const [created] = await db.users.create(
          [
            {
              ...payload,
              passwordHash,
              emailVerified: false,
              createdByUserId: actor._id,
              status: "Active",
              credentialState: "Temporary",
              temporaryPasswordExpiresAt: new Date(Date.now() + day),
            },
          ],
          { session: tx },
        );
        const target = created as unknown as User;
        await audit(db, tx, res, "account.create", actor, target);
        return publicUser(target);
      });
      sendData(res, { user, temporaryPassword });
    } catch (error) {
      rethrowDuplicate(error);
    }
  });

  router.patch(
    "/staff/users/:id",
    authenticateCompany,
    permit("accounts.edit"),
    async (req, res) => {
      const db = await database();
      const id = input(idInput, req.params["id"]);
      const changes = input(editInput, req.body);
      if (Object.keys(changes).length === 0) throw new HttpError("INVALID_BODY");
      try {
        const user = await db.connection.transaction(async (tx) => {
          const actor = await authorizeWrite(db, req, tx, "accounts.edit");
          const previous = await managedTarget(db, tx, res, actor, id, "accounts.edit");
          const emailChanged = changes.email !== undefined && changes.email !== previous.email;
          const user = await db.users
            .findOneAndUpdate(
              { _id: id, revision: previous.revision },
              {
                $set: {
                  ...changes,
                  ...(emailChanged && { emailVerified: false, credentialState: "Unset" }),
                },
                ...(emailChanged && {
                  $unset: { passwordHash: "", temporaryPasswordExpiresAt: "" },
                }),
                $inc: { revision: 1 },
              },
              { returnDocument: "after", session: tx },
            )
            .select("+email +mobile")
            .lean<User>();
          if (!user) throw new HttpError("CONFLICT");
          if (previous.role !== user.role || emailChanged) await revoke(db, tx, user._id);
          await audit(db, tx, res, "account.edit", actor, user, Object.keys(changes));
          return publicUser(user);
        });
        sendData(res, user);
      } catch (error) {
        rethrowDuplicate(error);
      }
    },
  );

  for (const action of accountActions) {
    const permission = `accounts.${action}` as const;
    router.post(
      `/staff/users/:id/${action}`,
      authenticateCompany,
      permit(permission),
      async (req, res) => {
        const db = await database();
        const id = input(idInput, req.params["id"]);
        const temporaryPassword = action === "reset" ? secret() : undefined;
        const passwordHash = temporaryPassword ? await hashPassword(temporaryPassword) : undefined;
        const user = await db.connection.transaction(async (tx) => {
          const actor = await authorizeWrite(db, req, tx, permission);
          const target = await managedTarget(db, tx, res, actor, id, permission);
          const set = passwordHash
            ? {
                passwordHash,
                credentialState: "Temporary",
                temporaryPasswordExpiresAt: new Date(Date.now() + day),
              }
            : action === "activate"
              ? { status: "Active" }
              : action === "deactivate"
                ? { status: "Inactive" }
                : {};
          const user = await db.users
            .findOneAndUpdate(
              { _id: id, revision: target.revision },
              { $set: set, $inc: { revision: 1 } },
              { returnDocument: "after", session: tx },
            )
            .select("+email +mobile")
            .lean<User>();
          if (!user) throw new HttpError("NOT_FOUND");
          await revoke(db, tx, user._id);
          await audit(db, tx, res, `account.${action}`, actor, user);
          return publicUser(user);
        });
        sendData(res, { user, ...(temporaryPassword && { temporaryPassword }) });
      },
    );
  }

  const propertyInput = z.strictObject({
    publicId: z.string().min(1).max(120),
    name: z.string().min(1).max(200),
    locality: z.string().min(1).max(120),
    zone: z.string().max(120).optional(),
    landmark: z.string().max(200).optional(),
    monthlyTier: z.string().max(80).optional(),
    roomOptions: z.array(z.string().max(80)).max(20),
    publishedFacts: z.array(z.string().max(200)).max(40),
    sourceUrl: z.string().url().optional(),
    retrievedOn: z.string().optional(),
    photos: z.array(z.record(z.string(), z.string())).max(20),
    provenance: z.array(z.record(z.string(), z.string())).max(80),
    state: z.enum(["Draft", "Review", "Published"]),
  });
  const unitInput = z.strictObject({
    propertyId: idInput,
    code: z.string().min(1).max(80),
    name: z.string().min(1).max(160),
    roomType: z.string().min(1).max(80),
    kind: z.enum(["Room", "Bed"]),
    capacity: z.number().int().min(1).max(50),
    parentUnitId: idInput.optional(),
    sellable: z.boolean().default(true),
  });

  router.get("/properties", async (req, res) => {
    const db = await database();
    const query = z
      .object({
        search: z.string().max(100).optional(),
        locality: z.string().max(120).optional(),
        state: z.enum(["Draft", "Review", "Published"]).optional(),
        page: z.coerce.number().int().min(1).default(1),
      })
      .parse(req.query);
    const filter = {
      archived: false,
      ...(query.state ? { state: query.state } : { state: "Published" }),
      ...(query.locality && { locality: query.locality }),
      ...(query.search && {
        $or: [
          { name: new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") },
          { publicId: query.search },
        ],
      }),
    };
    const rows = await db.properties
      .find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean();
    sendData(res, { properties: rows.slice(0, 25), hasMore: rows.length > 25 });
  });
  router.get("/properties/:id", async (req, res) => {
    const db = await database();
    const property = await db.properties
      .findOne({
        $or: [
          { publicId: req.params.id },
          ...(idInput.safeParse(req.params.id).success ? [{ _id: req.params.id }] : []),
        ],
        archived: false,
      })
      .lean();
    if (!property || property.state !== "Published") throw new HttpError("NOT_FOUND");
    sendData(res, property);
  });
  router.post("/properties", authenticateCompany, permit("properties.create"), async (req, res) => {
    const db = await database();
    const payload = input(propertyInput, req.body);
    const actor = authenticated(res).user;
    const created = await db.connection.transaction(async (tx) => {
      const [property] = await db.properties.create(
        [{ ...payload, createdAt: new Date(), updatedAt: new Date() }],
        { session: tx },
      );
      await audit(db, tx, res, "property.create", actor, undefined);
      return property;
    });
    sendData(res, created);
  });
  router.patch(
    "/properties/:id",
    authenticateCompany,
    permit("properties.edit"),
    async (req, res) => {
      const db = await database();
      const payload = input(propertyInput.partial(), req.body);
      const property = await db.properties
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: { ...payload, updatedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!property) throw new HttpError("NOT_FOUND");
      sendData(res, property);
    },
  );
  for (const [action, permission] of [
    ["review", "properties.review"],
    ["publish", "properties.publish"],
    ["archive", "properties.archive"],
  ] as const) {
    router.post(
      `/properties/:id/${action}`,
      authenticateCompany,
      permit(permission),
      async (req, res) => {
        const db = await database();
        const actor = authenticated(res).user;
        const set =
          action === "archive"
            ? { archived: true }
            : action === "publish"
              ? { state: "Published", publishedAt: new Date() }
              : { state: "Review" };
        const property = await db.properties
          .findOneAndUpdate(
            { _id: req.params.id, archived: false },
            { $set: set, $inc: { revision: 1 } },
            { returnDocument: "after" },
          )
          .lean();
        if (!property) throw new HttpError("NOT_FOUND");
        const auditSession = await db.connection.startSession();
        try {
          await audit(db, auditSession, res, `property.${action}`, actor);
        } finally {
          await auditSession.endSession();
        }
        sendData(res, property);
      },
    );
  }
  router.post("/units", authenticateCompany, permit("units.create"), async (req, res) => {
    const db = await database();
    const payload = input(unitInput, req.body);
    if (payload.kind === "Bed" && payload.capacity !== 1) throw new HttpError("INVALID_BODY");
    if (payload.kind === "Bed" && payload.parentUnitId) {
      const parent = await db.units.findOne({
        _id: payload.parentUnitId,
        propertyId: payload.propertyId,
        kind: "Room",
        archived: false,
      });
      if (!parent) throw new HttpError("INVALID_BODY");
    }
    const created = await db.units.create({
      ...payload,
      propertyId: payload.propertyId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    sendData(res, created);
  });
  router.get("/units", authenticateCompany, permit("units.view"), async (req, res) => {
    const db = await database();
    const propertyId = req.query.propertyId;
    const rows = await db.units
      .find({ archived: false, ...(typeof propertyId === "string" && { propertyId }) })
      .sort({ code: 1 })
      .lean();
    sendData(res, { units: rows });
  });
  router.patch("/units/:id", authenticateCompany, permit("units.edit"), async (req, res) => {
    const db = await database();
    const payload = input(unitInput.partial(), req.body);
    const current = await db.units.findOne({ _id: req.params.id, archived: false }).lean();
    if (!current) throw new HttpError("NOT_FOUND");
    const next = { ...current, ...payload };
    if (next.kind === "Bed" && next.capacity !== 1) throw new HttpError("INVALID_BODY");
    if (
      next.kind === "Bed" &&
      next.parentUnitId &&
      !(await db.units.exists({
        _id: next.parentUnitId,
        propertyId: next.propertyId,
        kind: "Room",
        archived: false,
      }))
    )
      throw new HttpError("INVALID_BODY");
    sendData(
      res,
      await db.units
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: { ...payload, updatedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean(),
    );
  });
  router.post(
    "/units/:id/archive",
    authenticateCompany,
    permit("units.archive"),
    async (req, res) => {
      const db = await database();
      const updated = await db.units
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: { archived: true, updatedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!updated) throw new HttpError("NOT_FOUND");
      sendData(res, updated);
    },
  );
  router.get("/owner/properties", authenticatePortal, async (_req, res) => {
    const auth = authenticated(res);
    if (auth.user.role !== "Property Owner") throw new HttpError("FORBIDDEN");
    const db = await database();
    const grants = await db.property_ownerships
      .find({ ownerUserId: auth.user._id, accessStatus: "Active", archived: false })
      .lean();
    sendData(res, {
      properties: await db.properties
        .find({
          _id: { $in: grants.map((grant) => grant.propertyId) },
          archived: false,
          state: "Published",
        })
        .lean(),
    });
  });
  router.get("/ownerships", authenticateCompany, permit("ownership.view"), async (_req, res) => {
    const db = await database();
    sendData(res, {
      ownerships: await db.property_ownerships
        .find({ archived: false })
        .sort({ createdAt: -1 })
        .lean(),
    });
  });
  router.post("/ownerships", authenticateCompany, permit("ownership.manage"), async (req, res) => {
    const db = await database();
    const payload = input(
      z.strictObject({
        propertyId: idInput,
        onboardingAlias: z.string().min(1).max(120),
        onboardingContact: z.string().max(160).optional(),
      }),
      req.body,
    );
    sendData(
      res,
      await db.property_ownerships.create({
        ...payload,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );
  });
  router.patch(
    "/ownerships/:id",
    authenticateCompany,
    permit("ownership.manage"),
    async (req, res) => {
      const db = await database();
      const payload = input(
        z.strictObject({
          onboardingAlias: z.string().min(1).max(120).optional(),
          onboardingContact: z.string().max(160).optional(),
          onboardingStatus: z.enum(["New", "Review", "Ready"]).optional(),
        }),
        req.body,
      );
      const updated = await db.property_ownerships
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: { ...payload, updatedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!updated) throw new HttpError("NOT_FOUND");
      sendData(res, updated);
    },
  );
  router.post(
    "/ownerships/:id/checks",
    authenticateCompany,
    permit("ownership.review"),
    async (req, res) => {
      const db = await database();
      const payload = input(
        z.strictObject({
          agreement: z.boolean(),
          identity: z.boolean(),
          photos: z.boolean(),
          terms: z.boolean(),
        }),
        req.body,
      );
      const onboardingStatus = Object.values(payload).every(Boolean) ? "Ready" : "Review";
      const updated = await db.property_ownerships
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          {
            $set: { checks: payload, onboardingStatus, updatedAt: new Date() },
            $inc: { revision: 1 },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!updated) throw new HttpError("NOT_FOUND");
      sendData(res, updated);
    },
  );
  router.post(
    "/ownerships/:id/grant",
    authenticateCompany,
    permit("ownership.grant"),
    async (req, res) => {
      const db = await database();
      const actor = authenticated(res).user;
      const record = await db.property_ownerships.findById(req.params.id);
      const checks = record?.checks as
        { agreement?: boolean; identity?: boolean; photos?: boolean; terms?: boolean } | undefined;
      if (
        !record ||
        !record.ownerUserId ||
        !checks?.agreement ||
        !checks.identity ||
        !checks.photos ||
        !checks.terms
      )
        throw new HttpError("INVALID_BODY");
      sendData(
        res,
        await db.property_ownerships
          .findByIdAndUpdate(
            req.params.id,
            {
              $set: { accessStatus: "Active", grantedByUserId: actor._id, grantedAt: new Date() },
              $inc: { revision: 1 },
            },
            { returnDocument: "after" },
          )
          .lean(),
      );
    },
  );
  router.post(
    "/ownerships/:id/revoke",
    authenticateCompany,
    permit("ownership.revoke"),
    async (req, res) => {
      const db = await database();
      const updated = await db.property_ownerships
        .findByIdAndUpdate(
          req.params.id,
          { $set: { accessStatus: "Revoked", revokedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!updated) throw new HttpError("NOT_FOUND");
      sendData(res, updated);
    },
  );
  return router;
}
