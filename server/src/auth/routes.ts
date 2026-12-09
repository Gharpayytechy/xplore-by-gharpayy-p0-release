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
  requireRole,
} from "./middleware.ts";
import {
  canUsePortal,
  hasPermission,
  managedRoles,
  permissionsFor,
  type Permission,
} from "./policy.ts";
import { assertAuthStorage } from "./storage.ts";
import { type Portal, type Purpose, type Session, type User } from "./models.ts";
import { allModels } from "../database/all-models.ts";
import { offerSnapshotSchema, invoiceIssuerSchema } from "../finance/schemas.ts";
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
  "/enquiries",
  "/availability",
  "/rate-rules",
  "/quotes",
  "/bookings",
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
  const registries = new WeakMap<Connection, ReturnType<typeof allModels>>();
  router.get("/catalogue", async (_req, res) => {
    const db = await database();
    const properties = await db.properties
      .find({ state: "Published", archived: false })
      .select(
        "publicId name locality zone landmark roomOptions publishedFacts photos sourceUrl retrievedOn",
      )
      .sort({ name: 1 })
      .lean();
    sendData(res, { properties });
  });
  router.get("/catalogue/:publicId", async (req, res) => {
    const db = await database();
    const property = await db.properties
      .findOne({ publicId: req.params.publicId, state: "Published", archived: false })
      .select(
        "publicId name locality zone landmark roomOptions publishedFacts photos sourceUrl retrievedOn",
      )
      .lean();
    if (!property) throw new HttpError("NOT_FOUND");
    sendData(res, property);
  });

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
      models = allModels(connection, manifest);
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
  const authenticateExternal = requireAuthentication("External", resolve);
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
  router.get("/owner/properties", authenticateExternal, async (_req, res) => {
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

  const enquiryBody = z
    .strictObject({
      kind: z.enum(["Stay", "VirtualTour", "InPersonTour", "Corporate", "Relocation", "Owner"]),
      alias: z.string().trim().min(1).max(120),
      channel: z.enum(["Staff", "Web"]),
      consent: z.strictObject({
        state: z.enum(["Unknown", "Recorded", "Declined"]),
        recordedAt: z.coerce.date().optional(),
        noticeVersion: z.string().max(40).optional(),
      }),
      contact: z
        .strictObject({
          name: z.string().max(120).optional(),
          phoneE164: z.string().max(30).optional(),
        })
        .optional(),
      preferences: z.record(z.string(), z.unknown()).optional(),
      intakeKeyDigest: z.string().max(128).optional(),
      intakePayloadDigest: z.string().max(128).optional(),
    })
    .superRefine((value, ctx) => {
      if (
        value.channel === "Web" &&
        value.consent.state === "Recorded" &&
        (!value.consent.recordedAt || !value.consent.noticeVersion)
      )
        ctx.addIssue({
          code: "custom",
          path: ["consent"],
          message: "Consent evidence is required.",
        });
    });
  const listQuery = z.object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    stage: z.string().optional(),
    search: z.string().max(80).optional(),
  });

  router.post("/enquiries", authenticateExternal, async (req, res) => {
    /* eslint-disable @typescript-eslint/no-explicit-any */
    const auth = authenticated(res);
    if (!hasPermission(principal(auth), "enquiries.create")) throw new HttpError("FORBIDDEN");
    const payload = input(enquiryBody, req.body);
    const db = (await database()) as any;
    const duplicate = payload.intakeKeyDigest
      ? await db.enquiries.findOne({ intakeKeyDigest: payload.intakeKeyDigest })
      : null;
    if (duplicate) {
      if (duplicate.intakePayloadDigest !== payload.intakePayloadDigest)
        throw new HttpError("CONFLICT");
      return sendData(res, duplicate);
    }
    const [created] = await db.enquiries.create([
      {
        ...payload,
        customerUserId: auth.user._id,
        consent: payload.consent,
        stage: "New",
        archived: false,
      },
    ]);
    sendData(res, created);
  });
  router.get("/enquiries", authenticateExternal, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.view")) throw new HttpError("FORBIDDEN");
    const query = input(listQuery, req.query);
    const db = (await database()) as any;
    const filter: any = { archived: false };
    if (actor.role === "Customer") filter.customerUserId = auth.user._id;
    if (query.stage) filter.stage = query.stage;
    const rows = await db.enquiries
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean();
    sendData(res, { enquiries: rows.slice(0, 25), hasMore: rows.length > 25 });
  });
  router.post(
    "/availability",
    authenticateCompany,
    permit("availability.manage"),
    async (req, res) => {
      const payload = input(
        z.strictObject({
          unitId: idInput,
          day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          state: z.enum(["Confirmed", "Unknown", "Blocked"]),
          capacity: z.number().int().min(0),
          reservedCount: z.number().int().min(0),
          reason: z.string().max(500).optional(),
        }),
        req.body,
      );
      if (
        payload.reservedCount > payload.capacity ||
        (payload.state !== "Confirmed" && payload.reservedCount !== 0)
      )
        throw new HttpError("INVALID_BODY");
      const db = (await database()) as any;
      const [row] = await db.availability.findOneAndUpdate(
        { unitId: payload.unitId, day: payload.day },
        {
          $set: payload,
          $setOnInsert: { createdAt: new Date(), revision: 1 },
          $currentDate: { updatedAt: true },
        },
        { upsert: true, returnDocument: "after" },
      );
      await db.audit_events.create({
        requestId: res.locals.requestId,
        actorUserId: authenticated(res).user._id,
        action: "availability.update",
        entityType: "availability",
        entityId: row._id,
        outcome: "Succeeded",
      });
      sendData(res, row);
    },
  );
  router.post("/rate-rules", authenticateCompany, permit("rate_rules.manage"), async (req, res) => {
    const payload = input(
      z.strictObject({
        unitId: idInput,
        from: z.string(),
        to: z.string(),
        validUntil: z.string(),
        kind: z.enum(["Base", "Weekday", "Weekend", "Seasonal"]),
        nightlyPaise: z.coerce.bigint().nonnegative().optional(),
        packages: z
          .array(
            z.strictObject({
              nights: z.number().int(),
              amountPaise: z.coerce.bigint().nonnegative(),
            }),
          )
          .default([]),
        depositPaise: z.coerce.bigint().nonnegative(),
        maintenancePaise: z.coerce.bigint().nonnegative(),
        foodPaise: z.coerce.bigint().nonnegative(),
        feesPaise: z.coerce.bigint().nonnegative(),
        maxDiscountPaise: z.coerce.bigint().nonnegative(),
        source: z.string().max(200),
      }),
      req.body,
    );
    if (!(payload.from < payload.to && payload.to <= payload.validUntil))
      throw new HttpError("INVALID_BODY");
    const db = (await database()) as any;
    const overlap = await db.rate_rules.findOne({
      unitId: payload.unitId,
      archived: false,
      kind: payload.kind,
      from: { $lt: payload.to },
      to: { $gt: payload.from },
    });
    if (overlap) throw new HttpError("CONFLICT");
    const [row] = await db.rate_rules.create([{ ...payload, archived: false, revision: 1 }]);
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: authenticated(res).user._id,
      action: "rate_rule.create",
      entityType: "rate_rules",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  const transition = z.enum([
    "New",
    "Qualified",
    "Quote",
    "Follow-up",
    "Confirmed",
    "Checked-in",
    "Checked-out",
    "Lost",
  ]);
  const transitionMap: Record<string, string[]> = {
    New: ["Qualified", "Lost"],
    Qualified: ["Quote", "Follow-up", "Lost"],
    Quote: ["Follow-up", "Confirmed", "Lost"],
    "Follow-up": ["Quote", "Confirmed", "Lost"],
    Confirmed: ["Checked-in", "Lost"],
    "Checked-in": ["Checked-out"],
    "Checked-out": [],
    Lost: [],
  };
  router.get("/staff/enquiries", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.view")) throw new HttpError("FORBIDDEN");
    const query = input(
      listQuery.extend({ assigneeId: idInput.optional(), kind: z.string().optional() }),
      req.query,
    );
    const db = (await database()) as any;
    const filter: any = {
      archived: false,
      ...(query.stage && { stage: query.stage }),
      ...(query.assigneeId && { assigneeId: query.assigneeId }),
      ...(query.kind && { kind: query.kind }),
    };
    if (actor.role === "Operator") filter.assigneeId = auth.user._id;
    const rows = await db.enquiries
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean();
    if (actor.role === "Reviewer")
      rows.forEach((row: any) => {
        delete row.contact;
        delete row.preferences;
        delete row.customerUserId;
      });
    sendData(res, { enquiries: rows.slice(0, 25), hasMore: rows.length > 25 });
  });
  router.get("/staff/enquiries/:id", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.view")) throw new HttpError("FORBIDDEN");
    const db = (await database()) as any;
    const filter: any = { _id: req.params.id, archived: false };
    if (actor.role === "Operator") filter.assigneeId = auth.user._id;
    const row = await db.enquiries.findOne(filter).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    if (actor.role === "Reviewer") {
      delete row.contact;
      delete row.preferences;
      delete row.customerUserId;
    }
    sendData(res, row);
  });
  router.patch("/staff/enquiries/:id", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.manage")) throw new HttpError("FORBIDDEN");
    const changes = input(
      z.strictObject({
        alias: z.string().max(120).optional(),
        assigneeId: idInput.nullable().optional(),
        propertyId: idInput.nullable().optional(),
        reason: z.string().max(500).optional(),
      }),
      req.body,
    );
    const db = (await database()) as any;
    const filter: any = { _id: req.params.id, archived: false };
    if (actor.role === "Operator") filter.assigneeId = auth.user._id;
    const row = await db.enquiries
      .findOneAndUpdate(
        filter,
        { $set: changes, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("NOT_FOUND");
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: authenticated(res).user._id,
      action: "enquiry.update",
      entityType: "enquiries",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  router.post("/staff/enquiries/:id/transition", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.manage")) throw new HttpError("FORBIDDEN");
    const payload = input(
      z.strictObject({ stage: transition, reason: z.string().max(500).optional() }),
      req.body,
    );
    const db = (await database()) as any;
    const filter: any = { _id: req.params.id, archived: false };
    if (actor.role === "Operator") filter.assigneeId = auth.user._id;
    const current = await db.enquiries.findOne(filter).lean();
    if (!current || !transitionMap[current.stage]?.includes(payload.stage))
      throw new HttpError("CONFLICT");
    const row = await db.enquiries
      .findOneAndUpdate(
        filter,
        { $set: payload, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
        { returnDocument: "after" },
      )
      .lean();
    sendData(res, row);
  });
  router.get(
    "/availability",
    authenticateCompany,
    permit("availability.view"),
    async (req, res) => {
      const q = input(z.object({ unitId: idInput, from: z.string(), to: z.string() }), req.query);
      if (q.from >= q.to) throw new HttpError("INVALID_BODY");
      const db = (await database()) as any;
      sendData(
        res,
        await db.availability
          .find({ unitId: q.unitId, day: { $gte: q.from, $lt: q.to } })
          .sort({ day: 1 })
          .lean(),
      );
    },
  );
  router.post(
    "/availability/range",
    authenticateCompany,
    permit("availability.manage"),
    async (req, res) => {
      const p = input(
        z.strictObject({
          unitId: idInput,
          from: z.string(),
          to: z.string(),
          state: z.enum(["Confirmed", "Unknown", "Blocked"]),
          capacity: z.number().int().min(0),
          reason: z.string().max(500).optional(),
        }),
        req.body,
      );
      if (p.from >= p.to || (p.state !== "Confirmed" && p.capacity !== 0))
        throw new HttpError("INVALID_BODY");
      const db = (await database()) as any;
      const rows: any[] = [];
      for (
        let d = new Date(`${p.from}T00:00:00Z`);
        d < new Date(`${p.to}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + 1)
      ) {
        const dayValue = d.toISOString().slice(0, 10);
        const existing = await db.availability.findOne({ unitId: p.unitId, day: dayValue });
        if (existing?.reservedCount > p.capacity) throw new HttpError("CONFLICT");
        rows.push(
          await db.availability
            .findOneAndUpdate(
              { unitId: p.unitId, day: dayValue },
              {
                $set: {
                  state: p.state,
                  capacity: p.capacity,
                  reservedCount: existing?.reservedCount ?? 0,
                  reason: p.reason,
                },
                $setOnInsert: { createdAt: new Date(), revision: 1 },
                $currentDate: { updatedAt: true },
              },
              { upsert: true, returnDocument: "after" },
            )
            .lean(),
        );
      }
      sendData(res, rows);
    },
  );
  router.get("/rate-rules", authenticateCompany, permit("rate_rules.view"), async (req, res) => {
    const q = input(
      z.object({
        unitId: idInput.optional(),
        kind: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
      }),
      req.query,
    );
    const db = (await database()) as any;
    sendData(
      res,
      await db.rate_rules
        .find({
          archived: false,
          ...(q.unitId && { unitId: q.unitId }),
          ...(q.kind && { kind: q.kind }),
        })
        .sort({ from: 1 })
        .skip((q.page - 1) * 25)
        .limit(25)
        .lean(),
    );
  });
  router.post(
    "/rate-rules/:id/approve",
    authenticateCompany,
    permit("rate_rules.manage"),
    async (req, res) => {
      const auth = authenticated(res);
      const db = (await database()) as any;
      const row = await db.rate_rules
        .findOneAndUpdate(
          { _id: req.params.id, archived: false, approvedAt: { $exists: false } },
          {
            $set: { approvedBy: auth.user._id, approvedAt: new Date() },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      await db.audit_events.create([
        {
          requestId: res.locals.requestId,
          actorUserId: authenticated(res).user._id,
          action: "rate_rule.approve",
          entityType: "rate_rules",
          entityId: row._id,
          outcome: "Succeeded",
        },
      ]);
      sendData(res, row);
    },
  );
  router.get(
    "/rate-rules/calculate",
    authenticateCompany,
    permit("rate_rules.view"),
    async (req, res) => {
      const q = input(
        z.object({
          unitId: idInput,
          day: z.string(),
          nights: z.coerce.number().int().min(1).max(28),
        }),
        req.query,
      );
      const db = (await database()) as any;
      const rules = await db.rate_rules
        .find({
          unitId: q.unitId,
          archived: false,
          approvedAt: { $exists: true },
          from: { $lte: q.day },
          to: { $gt: q.day },
        })
        .lean();
      if (!rules.length) throw new HttpError("NOT_FOUND");
      const base = rules.find((r: any) => r.kind === "Base");
      const selected = rules.find((r: any) => r.kind === "Seasonal") ?? base;
      if (!selected) throw new HttpError("NOT_FOUND");
      const amount =
        selected.packages?.find((p: any) => p.nights === q.nights)?.amountPaise ??
        selected.nightlyPaise * BigInt(q.nights);
      sendData(res, { rateRuleId: selected._id, amountPaise: amount.toString(), nights: q.nights });
    },
  );
  async function nextNumber(db: any, series: string, tx: any) {
    const row = await db.counters.findOneAndUpdate(
      { series },
      {
        $inc: { value: 1 },
        $setOnInsert: { createdAt: new Date(), updatedAt: new Date(), revision: 1 },
      },
      { upsert: true, returnDocument: "after", session: tx },
    );
    return row.value;
  }
  router.post("/quotes", authenticateCompany, permit("quotes.create"), async (req, res) => {
    const p = input(
      z.strictObject({
        enquiryId: idInput,
        unitId: idInput,
        checkIn: z.string(),
        checkOut: z.string(),
        quantity: z.number().int().min(1),
        expiresAt: z.coerce.date(),
        snapshot: z.record(z.string(), z.unknown()),
      }),
      req.body,
    );
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: any) => {
      const n = await nextNumber(db, "quote", tx);
      const [created] = await db.quotes.create(
        [{ ...p, seriesNumber: n, version: 1, archived: false, status: "Draft", revision: 1 }],
        { session: tx },
      );
      await db.audit_events.create(
        [
          {
            requestId: res.locals.requestId,
            actorUserId: authenticated(res).user._id,
            action: "quote.create",
            entityType: "quotes",
            entityId: created._id,
            outcome: "Succeeded",
          },
        ],
        { session: tx },
      );
      return created;
    });
    sendData(res, row);
  });
  router.get("/quotes", authenticateCompany, permit("quotes.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(
      res,
      await db.quotes.find({ archived: false }).sort({ createdAt: -1 }).limit(100).lean(),
    );
  });
  router.post(
    "/quotes/:id/approve",
    authenticateCompany,
    permit("quotes.manage"),
    async (req, res) => {
      const auth = authenticated(res);
      const db = (await database()) as any;
      const row = await db.quotes
        .findOneAndUpdate(
          { _id: req.params.id, status: "Draft", archived: false, expiresAt: { $gt: new Date() } },
          {
            $set: { status: "Approved", approvedBy: auth.user._id, approvedAt: new Date() },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      sendData(res, row);
    },
  );
  async function reserveDates(
    db: any,
    tx: any,
    unitId: string,
    from: string,
    to: string,
    quantity: number,
    excludeBookingId?: unknown,
  ) {
    const unit = await db.units.findById(unitId).session(tx).lean();
    if (!unit || unit.archived || (unit.kind === "Bed" && !unit.parentUnitId))
      throw new HttpError("CONFLICT");
    const related = [unit._id, ...(unit.parentUnitId ? [unit.parentUnitId] : [])];
    const siblingBeds = await db.units
      .find({ parentUnitId: unit._id, archived: false })
      .session(tx)
      .lean();
    if (unit.kind === "Room" && siblingBeds.some((bed: any) => bed.kind !== "Bed"))
      throw new HttpError("CONFLICT");
    related.push(...siblingBeds.map((bed: any) => bed._id));
    const days: string[] = [];
    for (
      let d = new Date(`${from}T00:00:00Z`);
      d < new Date(`${to}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1)
    )
      days.push(d.toISOString().slice(0, 10));
    const cells = await db.availability
      .find({ unitId, day: { $in: days }, state: "Confirmed" })
      .session(tx)
      .lean();
    if (
      cells.length !== days.length ||
      cells.some((c: any) => c.reservedCount + quantity > c.capacity)
    )
      throw new HttpError("CONFLICT");
    const overlap = await db.bookings
      .findOne({
        unitId: { $in: related },
        status: { $in: ["Confirmed", "Checked-in"] },
        checkIn: { $lt: to },
        checkOut: { $gt: from },
        ...(excludeBookingId ? { _id: { $ne: excludeBookingId } } : {}),
      })
      .session(tx)
      .lean();
    if (overlap) throw new HttpError("CONFLICT");
    for (const cell of cells) {
      const updated = await db.availability.updateOne(
        { _id: cell._id, reservedCount: cell.reservedCount },
        { $inc: { reservedCount: quantity, revision: 1 }, $currentDate: { updatedAt: true } },
        { session: tx },
      );
      if (!updated.modifiedCount) throw new HttpError("CONFLICT");
    }
  }
  router.post("/bookings", authenticateCompany, permit("bookings.manage"), async (req, res) => {
    const p = input(z.strictObject({ quoteId: idInput }), req.body);
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: any) => {
      const quote = await db.quotes
        .findOne({ _id: p.quoteId, status: "Approved", expiresAt: { $gt: new Date() } })
        .session(tx)
        .lean();
      if (!quote) throw new HttpError("CONFLICT");
      const existing = await db.bookings
        .findOne({ quoteId: quote._id, status: { $ne: "Cancelled" } })
        .session(tx);
      if (existing) throw new HttpError("CONFLICT");
      await reserveDates(db, tx, quote.unitId, quote.checkIn, quote.checkOut, quote.quantity);
      const [created] = await db.bookings.create(
        [
          {
            enquiryId: quote.enquiryId,
            quoteId: quote._id,
            unitId: quote.unitId,
            checkIn: quote.checkIn,
            checkOut: quote.checkOut,
            quantity: quote.quantity,
            status: "Confirmed",
            archived: false,
            revision: 1,
          },
        ],
        { session: tx },
      );
      await db.audit_events.create(
        [
          {
            requestId: res.locals.requestId,
            actorUserId: authenticated(res).user._id,
            action: "booking.create",
            entityType: "bookings",
            entityId: created._id,
            outcome: "Succeeded",
          },
        ],
        { session: tx },
      );
      return created;
    });
    sendData(res, row);
  });
  router.get("/bookings", authenticateCompany, permit("bookings.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.bookings.find({ archived: false }).sort({ checkIn: 1 }).lean());
  });
  const invoicePayload = z.strictObject({
    quoteId: idInput,
    bookingId: idInput.optional(),
    kind: z.enum(["Invoice", "Pro forma"]),
    documentDate: z.string(),
    dueDate: z.string(),
    issuer: invoiceIssuerSchema,
  });
  router.post("/invoices", authenticateCompany, permit("finance.manage"), async (req, res) => {
    const payload = input(invoicePayload, req.body);
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: any) => {
      const quote = await db.quotes
        .findOne({ _id: payload.quoteId, status: "Approved", expiresAt: { $gt: new Date() } })
        .session(tx)
        .lean();
      if (
        !quote ||
        (payload.bookingId && !(await db.bookings.exists({ _id: payload.bookingId }).session(tx)))
      )
        throw new HttpError("CONFLICT");
      if (!quote) throw new HttpError("CONFLICT");
      const snapshot = input(offerSnapshotSchema, quote.snapshot);
      const [created] = await db.invoices.create(
        [
          {
            ...payload,
            snapshot,
            status: "Draft",
            revision: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
        { session: tx },
      );
      await db.audit_events.create(
        [
          {
            requestId: res.locals.requestId,
            actorUserId: authenticated(res).user._id,
            action: "invoice.create",
            entityType: "invoices",
            entityId: created._id,
            outcome: "Succeeded",
          },
        ],
        { session: tx },
      );
      return created;
    });
    sendData(res, row);
  });
  router.get("/invoices", authenticateCompany, permit("finance.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.invoices.find({}).sort({ documentDate: -1 }).lean());
  });
  router.get("/invoices/:id", authenticateCompany, permit("finance.view"), async (req, res) => {
    const db = (await database()) as any;
    const invoice = await db.invoices.findById(req.params.id).lean();
    if (!invoice) throw new HttpError("NOT_FOUND");
    const ledger = await db.payments.aggregate([
      { $match: { invoiceId: invoice._id } },
      {
        $group: {
          _id: "$kind",
          charge: { $sum: "$chargePaise" },
          deposit: { $sum: "$depositPaise" },
        },
      },
    ]);
    const sum = (kind: string, field: string) =>
      BigInt(ledger.find((x: any) => x._id === kind)?.[field] ?? 0);
    const collected = sum("Collection", "charge");
    const refunded = sum("Refund", "charge");
    const heldDeposit = sum("Collection", "deposit") - sum("Refund", "deposit");
    sendData(res, {
      invoice,
      ledger,
      outstandingPaise: (
        BigInt(invoice.snapshot.totalPaise ?? 0) -
        collected +
        refunded
      ).toString(),
      heldDepositPaise: heldDeposit.toString(),
    });
  });
  router.patch("/invoices/:id", authenticateCompany, permit("finance.manage"), async (req, res) => {
    const payload = input(
      z.strictObject({
        dueDate: z.string().optional(),
        issuer: z.record(z.string(), z.unknown()).optional(),
        snapshot: z.record(z.string(), z.unknown()).optional(),
      }),
      req.body,
    );
    const db = (await database()) as any;
    const row = await db.invoices
      .findOneAndUpdate(
        { _id: req.params.id, status: "Draft" },
        { $set: payload, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("CONFLICT");
    sendData(res, row);
  });
  router.post(
    "/invoices/:id/issue",
    authenticateCompany,
    permit("finance.manage"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: any) => {
        const invoice = await db.invoices
          .findOne({ _id: req.params.id, status: "Draft" })
          .session(tx)
          .lean();
        if (!invoice) throw new HttpError("CONFLICT");
        const n = await nextNumber(db, invoice.kind === "Invoice" ? "invoice" : "proforma", tx);
        const updated = await db.invoices
          .findOneAndUpdate(
            { _id: invoice._id, status: "Draft" },
            {
              $set: {
                status: "Issued",
                number: `${invoice.kind === "Invoice" ? "INV" : "PRO"}-${n}`,
                issuedAt: new Date(),
              },
              $inc: { revision: 1 },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        await db.audit_events.create(
          [
            {
              requestId: res.locals.requestId,
              actorUserId: authenticated(res).user._id,
              action: "invoice.issue",
              entityType: "invoices",
              entityId: invoice._id,
              outcome: "Succeeded",
            },
          ],
          { session: tx },
        );
        return updated;
      });
      sendData(res, row);
    },
  );
  router.post(
    "/invoices/:id/void",
    authenticateCompany,
    permit("finance.manage"),
    async (req, res) => {
      const p = input(z.strictObject({ reason: z.string().min(1).max(500) }), req.body);
      const db = (await database()) as any;
      const current = await db.invoices.findOne({ _id: req.params.id, status: "Issued" }).lean();
      if (!current) throw new HttpError("CONFLICT");
      const ledger = await db.payments.aggregate([
        { $match: { invoiceId: current._id } },
        {
          $group: {
            _id: "$kind",
            charge: { $sum: "$chargePaise" },
            deposit: { $sum: "$depositPaise" },
          },
        },
      ]);
      const positive = ledger
        .filter((x: any) => x._id === "Collection")
        .reduce((n: bigint, x: any) => n + BigInt(x.charge) + BigInt(x.deposit), 0n);
      const refunded = ledger
        .filter((x: any) => x._id === "Refund")
        .reduce((n: bigint, x: any) => n + BigInt(x.charge) + BigInt(x.deposit), 0n);
      if (positive > refunded) throw new HttpError("CONFLICT");
      const row = await db.invoices
        .findOneAndUpdate(
          { _id: req.params.id, status: "Issued" },
          {
            $set: { status: "Void", voidedAt: new Date(), voidReason: p.reason },
            $inc: { revision: 1 },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      await db.audit_events.create({
        requestId: res.locals.requestId,
        actorUserId: authenticated(res).user._id,
        action: "invoice.void",
        entityType: "invoices",
        entityId: row._id,
        outcome: "Succeeded",
      });
      sendData(res, row);
    },
  );
  const paymentPayload = z.strictObject({
    invoiceId: idInput,
    kind: z.enum(["Collection", "Refund", "Credit"]),
    chargePaise: z.coerce.bigint().nonnegative(),
    depositPaise: z.coerce.bigint().nonnegative(),
    method: z.enum(["Cash record", "Bank record", "Other record"]).optional(),
    reference: z.string().max(200).optional(),
    referenceKey: z.string().max(200).optional(),
    reason: z.string().max(500).optional(),
    originalPaymentId: idInput.optional(),
  });
  router.post("/payments", authenticateCompany, permit("finance.manage"), async (req, res) => {
    const payload = input(paymentPayload, req.body);
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: any) => {
      const invoice = await db.invoices
        .findOne({ _id: payload.invoiceId, status: "Issued" })
        .session(tx)
        .lean();
      if (!invoice) throw new HttpError("CONFLICT");
      if (payload.referenceKey && payload.method) {
        const prior = await db.payments
          .findOne({
            method: payload.method,
            kind: payload.kind,
            referenceKey: payload.referenceKey,
          })
          .session(tx)
          .lean();
        if (prior) return prior;
      }
      const totals = await db.payments
        .aggregate([
          { $match: { invoiceId: invoice._id } },
          {
            $group: {
              _id: "$kind",
              charge: { $sum: "$chargePaise" },
              deposit: { $sum: "$depositPaise" },
            },
          },
        ])
        .session(tx);
      const collected = totals.find((x: any) => x._id === "Collection");
      const refunds = totals.find((x: any) => x._id === "Refund");
      if (
        payload.kind === "Collection" &&
        BigInt(collected?.charge ?? 0) + payload.chargePaise >
          BigInt(invoice.snapshot.totalPaise ?? 0)
      )
        throw new HttpError("CONFLICT");
      if (payload.kind === "Refund" && payload.originalPaymentId === undefined)
        throw new HttpError("INVALID_BODY");
      const collectedCharge = BigInt(collected?.charge ?? 0);
      const collectedDeposit = BigInt(collected?.deposit ?? 0);
      const refundedCharge = BigInt(refunds?.charge ?? 0);
      const refundedDeposit = BigInt(refunds?.deposit ?? 0);
      if (
        payload.kind === "Refund" &&
        (payload.chargePaise > collectedCharge - refundedCharge ||
          payload.depositPaise > collectedDeposit - refundedDeposit)
      )
        throw new HttpError("CONFLICT");
      if (
        payload.kind === "Credit" &&
        payload.chargePaise >
          BigInt(invoice.snapshot.totalPaise ?? 0) - collectedCharge + refundedCharge
      )
        throw new HttpError("CONFLICT");
      const n = await nextNumber(
        db,
        payload.kind === "Refund" ? "refund" : payload.kind === "Credit" ? "credit" : "receipt",
        tx,
      );
      const [created] = await db.payments.create(
        [
          {
            ...payload,
            recordedBy: authenticated(res).user._id,
            number: `${payload.kind.toUpperCase()}-${n}`,
            businessDate: new Date(),
          },
        ],
        { session: tx },
      );
      await db.audit_events.create(
        [
          {
            requestId: res.locals.requestId,
            actorUserId: authenticated(res).user._id,
            action: `payment.${payload.kind.toLowerCase()}`,
            entityType: "payments",
            entityId: created._id,
            outcome: "Succeeded",
          },
        ],
        { session: tx },
      );
      return created;
    });
    sendData(res, row);
  });
  router.get("/payments", authenticateCompany, permit("finance.view"), async (req, res) => {
    const db = (await database()) as any;
    sendData(
      res,
      await db.payments
        .find({ ...(req.query.invoiceId ? { invoiceId: req.query.invoiceId } : {}) })
        .sort({ businessDate: -1 })
        .lean(),
    );
  });
  const taskInput = z.strictObject({
    title: z.string().min(1).max(200),
    assigneeId: idInput.optional(),
    enquiryId: idInput.optional(),
    dueOn: z.string().optional(),
    priority: z.enum(["Low", "Normal", "High", "Urgent"]),
    reason: z.string().max(500).optional(),
  });
  router.post("/tasks", authenticateCompany, permit("tasks.manage"), async (req, res) => {
    const p = input(taskInput, req.body);
    const db = (await database()) as any;
    const [row] = await db.tasks.create([
      {
        ...p,
        status: "Open",
        archived: false,
        revision: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: authenticated(res).user._id,
      action: "task.create",
      entityType: "tasks",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  router.get("/tasks", authenticateCompany, permit("tasks.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.tasks.find({ archived: false }).sort({ dueOn: 1 }).lean());
  });
  router.patch("/tasks/:id", authenticateCompany, permit("tasks.manage"), async (req, res) => {
    const p = input(taskInput.partial(), req.body);
    const db = (await database()) as any;
    const row = await db.tasks
      .findOneAndUpdate(
        { _id: req.params.id, archived: false },
        { $set: p, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("NOT_FOUND");
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: authenticated(res).user._id,
      action: "task.update",
      entityType: "tasks",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  router.post("/tasks/:id/complete", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const db = (await database()) as any;
    const row = await db.tasks
      .findOneAndUpdate(
        {
          _id: req.params.id,
          archived: false,
          $or: [{ assigneeId: auth.user._id }, { assigneeId: { $exists: false } }],
        },
        { $set: { status: "Completed" }, $inc: { revision: 1 } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("FORBIDDEN");
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: auth.user._id,
      action: "task.complete",
      entityType: "tasks",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  router.post(
    "/tasks/:id/archive",
    authenticateCompany,
    permit("tasks.manage"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.tasks
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: { archived: true }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("NOT_FOUND");
      await db.audit_events.create({
        requestId: res.locals.requestId,
        actorUserId: authenticated(res).user._id,
        action: "task.archive",
        entityType: "tasks",
        entityId: row._id,
        outcome: "Succeeded",
      });
      sendData(res, row);
    },
  );
  const cohortInput = z.strictObject({
    name: z.string().min(1).max(200),
    employer: z.string().max(200),
    propertyId: idInput,
    quoteId: idInput,
    checkIn: z.string(),
    checkOut: z.string(),
    members: z
      .array(
        z.strictObject({
          name: z.string().min(1).max(160),
          email: z.string().email().max(200).optional(),
          allowancePaise: z.coerce.bigint().nonnegative().optional(),
        }),
      )
      .max(100),
    allowancePaise: z.coerce.bigint().nonnegative(),
    funding: z.string().max(200),
  });
  router.post("/cohorts", authenticateCompany, permit("cohorts.manage"), async (req, res) => {
    const p = input(cohortInput, req.body);
    if (p.checkIn >= p.checkOut) throw new HttpError("INVALID_BODY");
    const db = (await database()) as any;
    if (
      !(await db.quotes.exists({
        _id: p.quoteId,
        status: { $in: ["Approved", "Shared"] },
        expiresAt: { $gt: new Date() },
      }))
    )
      throw new HttpError("CONFLICT");
    const [row] = await db.cohorts.create([
      {
        ...p,
        approval: "Pending",
        archived: false,
        revision: 1,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    sendData(res, row);
  });
  router.patch("/cohorts/:id", authenticateCompany, permit("cohorts.manage"), async (req, res) => {
    const p = input(cohortInput.partial(), req.body);
    const db = (await database()) as any;
    const row = await db.cohorts
      .findOneAndUpdate(
        { _id: req.params.id, approval: "Pending", archived: false },
        { $set: p, $inc: { revision: 1 } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("CONFLICT");
    await db.audit_events.create({
      requestId: res.locals.requestId,
      actorUserId: authenticated(res).user._id,
      action: "cohort.update",
      entityType: "cohorts",
      entityId: row._id,
      outcome: "Succeeded",
    });
    sendData(res, row);
  });
  router.get("/cohorts", authenticateCompany, permit("cohorts.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.cohorts.find({ archived: false }).sort({ checkIn: 1 }).lean());
  });
  router.post(
    "/cohorts/:id/:decision",
    authenticateCompany,
    permit("cohorts.manage"),
    async (req, res) => {
      const decision = input(z.enum(["approve", "decline"]), req.params.decision);
      const db = (await database()) as any;
      if (decision === "approve") {
        const cohort = await db.cohorts.findById(req.params.id).lean();
        if (
          !cohort ||
          !(await db.quotes.exists({
            _id: cohort.quoteId,
            status: "Approved",
            expiresAt: { $gt: new Date() },
          }))
        )
          throw new HttpError("CONFLICT");
      }
      const row = await db.cohorts
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          {
            $set: { approval: decision === "approve" ? "Approved" : "Declined" },
            $inc: { revision: 1 },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("NOT_FOUND");
      if (decision === "approve" || decision === "decline")
        await db.audit_events.create({
          requestId: res.locals.requestId,
          actorUserId: authenticated(res).user._id,
          action: `cohort.${decision}`,
          entityType: "cohorts",
          entityId: row._id,
          outcome: "Succeeded",
        });
      sendData(res, row);
    },
  );
  router.get("/settings", authenticateCompany, permit("settings.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.settings.findOne({ key: "operations" }).lean());
  });
  router.patch(
    "/settings",
    authenticateCompany,
    requireRole(["Super Admin"], (res, auth, fields) => auditDenial(res, auth.user, fields)),
    async (req, res) => {
      const p = input(
        z.strictObject({
          zones: z.array(z.string().max(100)),
          hours: z.strictObject({ open: z.string(), close: z.string() }),
          routingPhone: z.string().max(40).optional(),
          finance: z
            .strictObject({
              paymentInstruction: z.string().max(1000).optional(),
              paymentVerified: z.boolean(),
            })
            .optional(),
        }),
        req.body,
      );
      const db = (await database()) as any;
      const row = await db.settings
        .findOneAndUpdate(
          { key: "operations" },
          {
            $set: p,
            $setOnInsert: { key: "operations", createdAt: new Date(), revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { upsert: true, returnDocument: "after" },
        )
        .lean();
      await db.audit_events.create({
        requestId: res.locals.requestId,
        actorUserId: authenticated(res).user._id,
        action: "settings.update",
        entityType: "settings",
        entityId: row._id,
        outcome: "Succeeded",
      });
      sendData(res, row);
    },
  );
  router.get("/reports/summary", authenticateCompany, permit("reports.view"), async (_req, res) => {
    const db = (await database()) as any;
    const [enquiries, bookings, tasks, cohorts] = await Promise.all([
      db.enquiries.countDocuments({ archived: false }),
      db.bookings.countDocuments({ archived: false, status: { $ne: "Cancelled" } }),
      db.tasks.countDocuments({ archived: false, status: "Completed" }),
      db.cohorts.countDocuments({ archived: false, approval: "Approved" }),
    ]);
    sendData(res, {
      enquiries,
      activeBookings: bookings,
      completedTasks: tasks,
      approvedCohorts: cohorts,
    });
  });
  router.get("/reports/:kind", authenticateCompany, permit("reports.view"), async (req, res) => {
    const q = input(
      z.object({
        from: z.string().optional(),
        to: z.string().optional(),
        format: z.enum(["json", "csv"]).default("json"),
      }),
      req.query,
    );
    const db = (await database()) as any;
    const range =
      q.from || q.to
        ? {
            createdAt: {
              ...(q.from ? { $gte: new Date(q.from) } : {}),
              ...(q.to ? { $lt: new Date(q.to) } : {}),
            },
          }
        : {};
    const kind = String(req.params.kind);
    const source: Record<string, any> = {
      enquiries: db.enquiries,
      inventory: db.availability,
      occupancy: db.bookings,
      bookings: db.bookings,
      finance: db.payments,
      tasks: db.tasks,
      cohorts: db.cohorts,
    };
    const model = source[kind];
    if (!model) throw new HttpError("NOT_FOUND");
    const rows = await model.find(range).lean();
    const reportFields: Record<string, string[]> = {
      enquiries: ["createdAt", "kind", "stage", "channel"],
      inventory: ["day", "unitId", "state", "capacity", "reservedCount"],
      occupancy: ["checkIn", "checkOut", "unitId", "quantity", "status"],
      bookings: ["checkIn", "checkOut", "unitId", "quantity", "status"],
      finance: ["businessDate", "invoiceId", "kind", "chargePaise", "depositPaise"],
      tasks: ["createdAt", "title", "priority", "status", "dueOn"],
      cohorts: ["createdAt", "name", "employer", "checkIn", "checkOut", "approval"],
    };
    const flattened = rows.map((row: any) =>
      Object.fromEntries((reportFields[kind] ?? []).map((field) => [field, row[field] ?? null])),
    );
    let metrics: Record<string, unknown> = {};
    if (kind === "enquiries") {
      const qualified = rows.filter((r: any) =>
        ["Qualified", "Quote", "Confirmed", "Checked-in", "Checked-out"].includes(r.stage),
      ).length;
      metrics = {
        submitted: rows.length,
        qualified,
        conversionRate: rows.length ? qualified / rows.length : 0,
      };
    }
    if (kind === "occupancy") {
      const confirmed = rows
        .filter((r: any) => ["Confirmed", "Checked-in"].includes(r.status))
        .reduce((n: number, r: any) => n + Number(r.quantity ?? 0), 0);
      metrics = {
        activeBookings: confirmed,
        occupiedUnits: new Set(
          rows
            .filter((r: any) => ["Confirmed", "Checked-in"].includes(r.status))
            .map((r: any) => String(r.unitId)),
        ).size,
      };
    }
    if (kind === "finance") {
      const collections = rows
        .filter((r: any) => r.kind === "Collection")
        .reduce((n: bigint, r: any) => n + BigInt(r.chargePaise ?? 0), 0n);
      const refunds = rows
        .filter((r: any) => r.kind === "Refund")
        .reduce((n: bigint, r: any) => n + BigInt(r.chargePaise ?? 0), 0n);
      const deposits = rows
        .filter((r: any) => r.kind === "Collection")
        .reduce((n: bigint, r: any) => n + BigInt(r.depositPaise ?? 0), 0n);
      const returned = rows
        .filter((r: any) => r.kind === "Refund")
        .reduce((n: bigint, r: any) => n + BigInt(r.depositPaise ?? 0), 0n);
      metrics = {
        collectedPaise: collections.toString(),
        refundedPaise: refunds.toString(),
        outstandingPaise: (collections - refunds).toString(),
        heldDepositsPaise: (deposits - returned).toString(),
      };
    }
    if (q.format === "csv") {
      const keys = reportFields[kind] ?? ["count"];
      const safe = (value: unknown) => {
        const text = typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
        return /^[=+\-@]/.test(text) ? `'${text}` : `"${text.replaceAll('"', '""')}"`;
      };
      const csv = [
        keys.join(","),
        ...flattened.map((row: any) => keys.map((key) => safe(row[key])).join(",")),
      ].join("\n");
      res.type("text/csv").send(csv);
      return;
    }
    sendData(res, {
      kind,
      from: q.from ?? null,
      to: q.to ?? null,
      rows,
      count: rows.length,
      metrics,
    });
  });
  const appliedRate = z.strictObject({
    rateRuleId: idInput,
    from: z.string(),
    to: z.string(),
    kind: z.enum(["Base", "Weekday", "Weekend", "Seasonal"]),
    amountPaise: z.coerce.bigint().nonnegative(),
    packageNights: z.number().int().positive().optional(),
    source: z.string().max(200),
  });
  const quoteLine = z.strictObject({
    lineId: z.string().max(80),
    label: z.string().max(200),
    quantity: z.number().int().positive(),
    unitPaise: z.coerce.bigint().nonnegative(),
    taxBps: z.number().int().min(0).max(10000),
    taxInclusive: z.boolean(),
  });
  void appliedRate;
  void quoteLine;
  /* legacy inline schema removed in favor of the shared contract
  const legacyOfferSnapshot = z.strictObject({
    alias: z.string().max(200),
    propertyPublicId: z.string().max(120),
    propertyName: z.string().max(200),
    zone: z.string().max(120),
    roomLabel: z.string().max(200),
    guests: z.number().int().positive(),
    basis: z.enum(["Nightly", "Package", "Custom"]),
    appliedRates: z.array(appliedRate),
    lines: z.array(quoteLine),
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
  }); */
  const offerSnapshot = offerSnapshotSchema;
  router.patch("/quotes/:id", authenticateCompany, permit("quotes.create"), async (req, res) => {
    const payload = input(
      z.strictObject({ snapshot: offerSnapshot, expiresAt: z.coerce.date().optional() }),
      req.body,
    );
    const db = (await database()) as any;
    const row = await db.quotes
      .findOneAndUpdate(
        { _id: req.params.id, status: "Draft", archived: false },
        { $set: payload, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
        { returnDocument: "after" },
      )
      .lean();
    if (!row) throw new HttpError("CONFLICT");
    sendData(res, row);
  });
  router.get("/quotes/:id", authenticateCompany, permit("quotes.view"), async (req, res) => {
    const db = (await database()) as any;
    const row = await db.quotes.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    sendData(res, row);
  });
  router.get(
    "/quotes/:id/history",
    authenticateCompany,
    permit("quotes.view"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.quotes.findById(req.params.id).lean();
      if (!row) throw new HttpError("NOT_FOUND");
      sendData(
        res,
        await db.quotes
          .find({
            $or: [
              { _id: row._id },
              { previousQuoteId: row._id },
              { seriesNumber: row.seriesNumber },
            ],
          })
          .sort({ version: 1 })
          .lean(),
      );
    },
  );
  router.post(
    "/quotes/:id/revise",
    authenticateCompany,
    permit("quotes.create"),
    async (req, res) => {
      const payload = input(
        z.strictObject({ snapshot: offerSnapshot, expiresAt: z.coerce.date() }),
        req.body,
      );
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: any) => {
        const previous = await db.quotes
          .findOne({ _id: req.params.id, archived: false, status: { $in: ["Approved", "Shared"] } })
          .session(tx)
          .lean();
        if (!previous) throw new HttpError("CONFLICT");
        const [created] = await db.quotes.create(
          [
            {
              enquiryId: previous.enquiryId,
              unitId: previous.unitId,
              seriesNumber: previous.seriesNumber,
              version: previous.version + 1,
              previousQuoteId: previous._id,
              checkIn: previous.checkIn,
              checkOut: previous.checkOut,
              quantity: previous.quantity,
              expiresAt: payload.expiresAt,
              snapshot: payload.snapshot,
              status: "Draft",
              archived: false,
              revision: 1,
            },
          ],
          { session: tx },
        );
        await db.quotes.updateOne(
          { _id: previous._id, status: previous.status },
          { $set: { status: "Superseded" }, $inc: { revision: 1 } },
          { session: tx },
        );
        await db.audit_events.create(
          [
            {
              requestId: res.locals.requestId,
              actorUserId: authenticated(res).user._id,
              action: "quote.revise",
              entityType: "quotes",
              entityId: created._id,
              outcome: "Succeeded",
            },
          ],
          { session: tx },
        );
        return created;
      });
      sendData(res, row);
    },
  );
  router.post(
    "/quotes/:id/share",
    authenticateCompany,
    permit("quotes.manage"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.quotes
        .findOneAndUpdate(
          { _id: req.params.id, status: "Approved", archived: false },
          { $set: { status: "Shared", sharedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      sendData(res, row);
    },
  );
  router.get("/bookings/:id", authenticateCompany, permit("bookings.view"), async (req, res) => {
    const db = (await database()) as any;
    const row = await db.bookings.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    sendData(res, row);
  });
  async function changeBookingStatus(req: Request, res: Response, nextStatus: string) {
    const db = (await database()) as any;
    const row = await db.bookings.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    const allowed: Record<string, string[]> = {
      Confirmed: ["Checked-in", "Cancelled"],
      "Checked-in": ["Checked-out", "Cancelled"],
    };
    if (!allowed[row.status]?.includes(nextStatus)) throw new HttpError("CONFLICT");
    if (nextStatus === "Cancelled") {
      await db.connection.transaction(async (tx: any) => {
        const days: string[] = [];
        for (
          let d = new Date(`${row.checkIn}T00:00:00Z`);
          d < new Date(`${row.checkOut}T00:00:00Z`);
          d.setUTCDate(d.getUTCDate() + 1)
        )
          days.push(d.toISOString().slice(0, 10));
        await db.availability.updateMany(
          { unitId: row.unitId, day: { $in: days }, reservedCount: { $gte: row.quantity } },
          {
            $inc: { reservedCount: -row.quantity, revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { session: tx },
        );
        await db.bookings.updateOne(
          { _id: row._id, status: row.status },
          {
            $set: { status: nextStatus, reason: "Cancelled" },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { session: tx },
        );
      });
    } else
      await db.bookings.updateOne(
        { _id: row._id, status: row.status },
        { $set: { status: nextStatus }, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
      );
    await db.audit_events.create([
      {
        requestId: res.locals.requestId,
        actorUserId: authenticated(res).user._id,
        action: `booking.${nextStatus.toLowerCase()}`,
        entityType: "bookings",
        entityId: row._id,
        outcome: "Succeeded",
      },
    ]);
    sendData(res, { ...row, status: nextStatus });
  }
  router.post(
    "/bookings/:id/check-in",
    authenticateCompany,
    permit("bookings.manage"),
    (req, res, next) => {
      void changeBookingStatus(req, res, "Checked-in").catch(next);
    },
  );
  router.post(
    "/bookings/:id/check-out",
    authenticateCompany,
    permit("bookings.manage"),
    (req, res, next) => {
      void changeBookingStatus(req, res, "Checked-out").catch(next);
    },
  );
  router.post(
    "/bookings/:id/cancel",
    authenticateCompany,
    permit("bookings.manage"),
    (req, res, next) => {
      void changeBookingStatus(req, res, "Cancelled").catch(next);
    },
  );
  router.post(
    "/bookings/:id/extend",
    authenticateCompany,
    permit("bookings.manage"),
    async (req, res) => {
      const p = input(z.strictObject({ quoteId: idInput }), req.body);
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: any) => {
        const booking = await db.bookings
          .findOne({ _id: req.params.id, status: "Checked-in", archived: false })
          .session(tx)
          .lean();
        const quote = await db.quotes
          .findOne({ _id: p.quoteId, status: "Approved", expiresAt: { $gt: new Date() } })
          .session(tx)
          .lean();
        if (
          !booking ||
          !quote ||
          String(quote.unitId) !== String(booking.unitId) ||
          quote.quantity !== booking.quantity ||
          quote.checkIn !== booking.checkOut ||
          quote.checkOut <= quote.checkIn
        )
          throw new HttpError("CONFLICT");
        await reserveDates(
          db,
          tx,
          quote.unitId,
          quote.checkIn,
          quote.checkOut,
          quote.quantity,
          booking._id,
        );
        return db.bookings
          .findOneAndUpdate(
            { _id: booking._id, status: "Checked-in", checkOut: booking.checkOut },
            {
              $set: { checkOut: quote.checkOut, quoteId: quote._id },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
      });
      await db.audit_events.create([
        {
          requestId: res.locals.requestId,
          actorUserId: authenticated(res).user._id,
          action: "booking.extend",
          entityType: "bookings",
          entityId: row._id,
          outcome: "Succeeded",
        },
      ]);
      sendData(res, row);
    },
  );
  return router;
}
