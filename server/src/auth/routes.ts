import { randomUUID } from "node:crypto";
import { Router, raw, type Request, type Response } from "express";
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
  companyRoles,
  hasPermission,
  managedRoles,
  permissionsFor,
  type Permission,
} from "./policy.ts";
import { assertAuthStorage } from "./storage.ts";
import { type Portal, type Purpose, type Session, type User } from "./models.ts";
import { allModels, type AllModels } from "../database/all-models.ts";
import {
  httpsSource,
  propertyInput,
  propertyRevision,
  propertySlug,
  sourcedPhoto,
} from "../property/contracts.ts";
import {
  cleanPropertyMedia,
  encodePropertyImage,
  filePropertyMediaStorage,
  isStagedFor,
  maxPhotoBytes,
  propertyMediaDirectory,
  readPropertyImage,
  uploadAssetKey,
  type PropertyMediaStorage,
} from "../property/media.ts";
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
// Guest name and contact number for company roles (D3). Dedupe key and digests stay hidden.
const guestContact = "+alias +contact.name +contact.phoneE164";
const confirmed = z
  .strictObject({ ...details, password, confirmPassword: password })
  .refine((value) => value.password === value.confirmPassword);
// "Sign in as" is a claim checked against the stored role; it never grants permissions.
const loginInput = z.strictObject({
  email,
  password: z.string().min(1).max(128),
  role: z.enum(["Customer", "Property Owner", "Super Admin", "Staff"]),
});
const changeInput = z
  .strictObject({
    currentPassword: z.string().min(1).max(128).optional(),
    password,
    confirmPassword: password,
  })
  .refine(
    (value) => value.password === value.confirmPassword && value.password !== value.currentPassword,
  );
// Super Admin chooses the initial password; no temporary credential is generated.
const setPasswordInput = z
  .strictObject({ password, confirmPassword: password })
  .refine((value) => value.password === value.confirmPassword);
const createInput = z
  .strictObject({ ...details, role: managedRole, password, confirmPassword: password })
  .refine((value) => value.password === value.confirmPassword);
const editInput = z.strictObject({ ...details, role: managedRole }).partial();
const routePaths = [
  "/auth/register",
  "/auth/:portal/login",
  "/auth/:portal/session",
  "/auth/:portal/logout",
  "/auth/:portal/password",
  "/staff/users",
  "/staff/directory",
  "/staff/properties/options",
  "/staff/properties/:id/photos",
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
    ...(user.mobile !== undefined && { mobile: user.mobile }),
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
  media: PropertyMediaStorage = filePropertyMediaStorage(propertyMediaDirectory()),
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
  const publishedProperties = { state: "Published", archived: false };
  const publicFields = [
    "publicId",
    "name",
    "locality",
    "zone",
    "landmark",
    "roomOptions",
    "publishedFacts",
    "monthlyTier",
    "publishedStayMonths",
    "monthlyBand",
    "amenityNotes",
    "houseRules",
    "policy",
    "depositTerms",
    "cancellationTerms",
    "photos",
    "sourceUrl",
    "retrievedOn",
  ] as const;
  type PhotoRow = {
    origin?: "sourced" | "uploaded";
    assetKey: string;
    alt: string;
    sourceUrl?: string;
    matchedHeading?: string;
    verifiedOn?: string;
    rightsConfirmedAt?: Date;
    rightsConfirmedByUserId?: unknown;
    approvedAt?: Date;
    approvedByUserId?: unknown;
  };
  type PropertyRow = Partial<Record<(typeof publicFields)[number], unknown>> & {
    _id: unknown;
    publicId: string;
    photos: PhotoRow[];
    sourceUrl?: string;
    zone?: string;
    retrievedOn?: string;
    verification?: {
      origin?: "imported" | "manual";
      verifiedByUserId?: unknown;
      verifiedAt?: Date;
    };
    state: string;
    provenance: { sourceUrl: string; checkedOn: string }[];
  };
  function publicProperty(property: PropertyRow) {
    const { photos, ...fields } = property;
    return {
      ...Object.fromEntries(
        publicFields.filter((key) => key !== "photos").map((key) => [key, fields[key]]),
      ),
      photos: (photos ?? []).flatMap<Record<string, unknown>>((photo) =>
        photo.origin === "uploaded"
          ? photo.approvedAt && photo.approvedByUserId
            ? [{ origin: "uploaded", assetKey: photo.assetKey, alt: photo.alt }]
            : []
          : [
              {
                origin: "sourced",
                assetKey: photo.assetKey,
                alt: photo.alt,
                sourceUrl: photo.sourceUrl,
                matchedHeading: photo.matchedHeading,
                verifiedOn: photo.verifiedOn,
              },
            ],
      ),
    };
  }
  async function findPublished(db: Database, publicId: string) {
    return db.properties
      .findOne({ publicId, ...publishedProperties })
      .select(publicFields.join(" "))
      .setOptions({ useBigInt64: true })
      .lean<PropertyRow | null>();
  }
  router.get("/catalogue", async (_req, res) => {
    const db = await database();
    const properties = await db.properties
      .find(publishedProperties)
      .select(publicFields.join(" "))
      .setOptions({ useBigInt64: true })
      .sort({ name: 1, _id: 1 })
      .lean<PropertyRow[]>();
    sendData(res, { properties: properties.map(publicProperty) });
  });
  router.get("/catalogue/:publicId", async (req, res) => {
    const property = await findPublished(await database(), req.params.publicId);
    if (!property) throw new HttpError("NOT_FOUND");
    sendData(res, publicProperty(property));
  });
  router.get("/catalogue/:publicId/media/:key", async (req, res) => {
    const property = await findPublished(await database(), req.params.publicId);
    if (
      !property?.photos.some(
        (photo) =>
          photo.origin === "uploaded" &&
          photo.assetKey === req.params.key &&
          photo.approvedAt &&
          photo.approvedByUserId,
      )
    ) {
      throw new HttpError("NOT_FOUND");
    }
    res
      .set("Cross-Origin-Resource-Policy", "cross-origin")
      .type("webp")
      .send(await readPropertyImage(media, req.params.key));
  });

  async function database(): Promise<{ connection: Connection } & AllModels> {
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

  // Every authenticated surface shares the loopback, origin and CSRF guard; only the public
  // catalogue reads stay outside it.
  router.use(
    [
      "/auth",
      "/staff",
      "/properties",
      "/units",
      "/ownerships",
      "/owner",
      "/enquiries",
      "/availability",
      "/rate-rules",
      "/quotes",
      "/bookings",
      "/invoices",
      "/payments",
      "/tasks",
      "/cohorts",
      "/settings",
      "/reports",
    ],
    (req, _res, next) => {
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
    },
  );
  router.options(routePaths, (_req, res) => res.status(204).end());

  /** Strict Gregorian YYYY-MM-DD business date. */
  const businessDay = z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    }, "Invalid date.");
  /** Today in the Asia/Kolkata business timezone (UTC+05:30, no DST). */
  function businessToday(now = Date.now()) {
    return new Date(now + 330 * 60_000).toISOString().slice(0, 10);
  }
  /** Nights of a checkout-exclusive stay. */
  function stayDays(from: string, to: string) {
    const days: string[] = [];
    for (
      let d = new Date(`${from}T00:00:00Z`);
      d < new Date(`${to}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1)
    )
      days.push(d.toISOString().slice(0, 10));
    return days;
  }
  const audited = (res: Response, action: string, entityType: string, entityId: unknown) => ({
    requestId: res.locals.requestId,
    actorUserId: authenticated(res).user._id,
    action,
    entityType,
    entityId,
    outcome: "Succeeded",
  });
  /** Quotes that may back reservations, documents and cohorts. Shared stays approved content. */
  const eligibleQuote = () => ({
    status: { $in: ["Approved", "Shared"] },
    archived: false,
    expiresAt: { $gt: new Date() },
  });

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
    const { email, password, role } = input(loginInput, req.body);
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
      // Selected role must equal the stored role and belong to this portal. Every failure shares
      // one generic response, so a mismatch reveals neither the account nor its real role.
      user.role !== role ||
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

  // Assignee directory: active Super Admin and Staff, names only, searched and paged on the
  // server (or fetched by id) so selectors and labels never depend on a capped full list.
  router.get("/staff/directory", authenticateCompany, async (req, res) => {
    const actor = principal(authenticated(res));
    if (!hasPermission(actor, "tasks.view") && !hasPermission(actor, "enquiries.view"))
      throw new HttpError("FORBIDDEN");
    const query = input(
      z.strictObject({
        search: z.string().trim().max(100).optional(),
        page: z.coerce.number().int().min(1).max(1000).default(1),
        ids: z
          .string()
          .max(25 * 25)
          .optional(),
      }),
      req.query,
    );
    const ids = query.ids ? query.ids.split(",").filter(Boolean) : undefined;
    if (ids && (ids.length > 25 || ids.some((id) => !idInput.safeParse(id).success)))
      throw new HttpError("INVALID_BODY");
    const db = await database();
    const filter: Record<string, unknown> = { role: { $in: [...companyRoles] } };
    if (ids) filter._id = { $in: ids };
    else {
      filter.status = "Active";
      if (query.search)
        filter.displayName = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    }
    const rows = await db.users
      .find(filter)
      .select("_id displayName role status")
      .sort({ displayName: 1, _id: 1 })
      .skip(ids ? 0 : (query.page - 1) * 25)
      .limit(26)
      .lean<Array<{ _id: unknown; displayName: string; status: string }>>();
    sendData(res, {
      people: rows.slice(0, 25).map((row) => ({
        id: String(row._id),
        displayName: row.displayName,
        active: row.status === "Active",
      })),
      hasMore: rows.length > 25,
    });
  });

  router.post("/staff/users", authenticateCompany, permit("accounts.create"), async (req, res) => {
    const db = await database();
    const {
      password: initial,
      confirmPassword: _confirm,
      ...payload
    } = input(createInput, req.body);
    const passwordHash = await hashPassword(initial);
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
              credentialState: "Permanent",
              passwordChangedAt: new Date(),
            },
          ],
          { session: tx },
        );
        const target = created as unknown as User;
        await audit(db, tx, res, "account.create", actor, target);
        return publicUser(target);
      });
      sendData(res, { user });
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
        // "reset" is the Super Admin's Set New Password: the chosen password replaces any
        // permanent or previously issued temporary credential, and every session is revoked.
        const chosen = action === "reset" ? input(setPasswordInput, req.body).password : undefined;
        const passwordHash = chosen ? await hashPassword(chosen) : undefined;
        const user = await db.connection.transaction(async (tx) => {
          const actor = await authorizeWrite(db, req, tx, permission);
          const target = await managedTarget(db, tx, res, actor, id, permission);
          const set = passwordHash
            ? { passwordHash, credentialState: "Permanent", passwordChangedAt: new Date() }
            : action === "activate"
              ? { status: "Active" }
              : action === "deactivate"
                ? { status: "Inactive" }
                : {};
          const user = await db.users
            .findOneAndUpdate(
              { _id: id, revision: target.revision },
              {
                $set: set,
                ...(passwordHash && { $unset: { temporaryPasswordExpiresAt: "" } }),
                $inc: { revision: 1 },
              },
              { returnDocument: "after", session: tx },
            )
            .select("+email +mobile")
            .lean<User>();
          if (!user) throw new HttpError("NOT_FOUND");
          await revoke(db, tx, user._id);
          await audit(db, tx, res, `account.${action}`, actor, user);
          return publicUser(user);
        });
        sendData(res, { user });
      },
    );
  }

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

  const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const propertyQuery = z.object({
    search: z.string().max(100).optional(),
    locality: z.string().max(120).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
  });
  const propertyFilter = (query: z.infer<typeof propertyQuery>) => ({
    archived: false,
    ...(query.locality && { locality: query.locality }),
    ...(query.search && {
      $or: [{ name: new RegExp(escapeRegex(query.search), "i") }, { publicId: query.search }],
    }),
  });
  // Public reads only ever see Published, non-archived records; a state parameter is refused
  // rather than silently ignored so stale clients cannot assume drafts are reachable here.
  router.get("/properties", async (req, res) => {
    const db = await database();
    const query = input(
      propertyQuery.extend({ state: z.literal("Published").optional() }),
      req.query,
    );
    const filter = { ...propertyFilter(query), state: "Published" };
    const rows = await db.properties
      .find(filter)
      .select(publicFields.join(" "))
      .setOptions({ useBigInt64: true })
      .sort({ name: 1, _id: 1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean<PropertyRow[]>();
    sendData(res, { properties: rows.slice(0, 25).map(publicProperty), hasMore: rows.length > 25 });
  });
  router.get(
    "/staff/properties/options",
    authenticateCompany,
    permit("properties.view"),
    async (_req, res) => {
      const db = await database();
      const localities = await db.properties.distinct("locality", { archived: false });
      const settings = await db.settings.findOne({ key: "operations" }).select("zones").lean();
      sendData(res, { localities, zones: settings?.zones ?? [] });
    },
  );

  // Staff listing across every workflow state, with optional id resolution for selectors.
  router.get(
    "/staff/properties",
    authenticateCompany,
    permit("properties.view"),
    async (req, res) => {
      const db = await database();
      const query = input(
        propertyQuery.extend({
          state: z.enum(["Draft", "Review", "Published"]).optional(),
          ids: z
            .string()
            .max(25 * 25)
            .transform((value) => value.split(",").filter(Boolean))
            .pipe(z.array(idInput).max(25))
            .optional(),
        }),
        req.query,
      );
      const filter = {
        ...propertyFilter(query),
        ...(query.state && { state: query.state }),
        ...(query.ids && { _id: { $in: query.ids } }),
      };
      const rows = await db.properties
        .find(filter)
        .setOptions({ useBigInt64: true })
        .sort({ name: 1, _id: 1 })
        .skip((query.page - 1) * 25)
        .limit(26)
        .lean();
      sendData(res, { properties: rows.slice(0, 25), hasMore: rows.length > 25 });
    },
  );
  router.get("/properties/:id", async (req, res) => {
    const property = await findPublished(await database(), req.params.id);
    if (!property) throw new HttpError("NOT_FOUND");
    sendData(res, publicProperty(property));
  });

  const editable = { archived: false, state: "Draft" };
  const propertyIdParam = (req: Request) => input(idInput, req.params["id"]);
  const requirePropertyInput = <T>(schema: z.ZodType<T>, value: unknown) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      const messages = result.error.issues.map(
        (issue) => `${issue.path.join(".") || "Property"} — ${issue.message}`,
      );
      throw new HttpError("INVALID_BODY", messages.join(" ").slice(0, 800));
    }
    return result.data;
  };
  const auditProperty = (
    db: Database,
    tx: ClientSession,
    res: Response,
    action: string,
    id: unknown,
    fields: string[],
  ) =>
    db.audit_events.create(
      [
        {
          ...audited(res, `property.${action}`, "properties", id),
          change: { fields },
        },
      ],
      { session: tx },
    );
  // A new active dependency must write the same property row as archive. A concurrent
  // transaction retries against the latest state instead of attaching to an archived record.
  async function guardPropertyDependency(
    db: Database,
    tx: ClientSession,
    res: Response,
    id: unknown,
    collection: string,
  ) {
    const guarded = await db.properties
      .findOneAndUpdate({ _id: id, archived: false }, { $inc: { revision: 1 } }, { session: tx })
      .select("_id")
      .lean();
    if (!guarded) throw new HttpError("CONFLICT", "Choose an active property.");
    await auditProperty(db, tx, res, "dependency", guarded._id, [collection]);
  }
  const checkZone = async (db: Database, tx: ClientSession, zone?: string | null) => {
    if (!zone) return;
    const settings = await db.settings.findOne({ key: "operations" }).session(tx).lean();
    if (!settings?.zones?.includes(zone)) {
      throw new HttpError("INVALID_BODY", "Choose a configured operational zone.");
    }
  };
  const propertyChanges = (values: Record<string, unknown>) => ({
    $set: Object.fromEntries(Object.entries(values).filter(([, value]) => value !== null)),
    $unset: Object.fromEntries(
      Object.entries(values)
        .filter(([, value]) => value === null)
        .map(([key]) => [key, ""]),
    ),
  });
  router.post("/properties", authenticateCompany, permit("properties.create"), async (req, res) => {
    const db = await database();
    const payload = requirePropertyInput(propertyInput.omit({ photos: true }), req.body);
    const values = propertyChanges({
      ...payload,
      verification: {
        origin: payload.sourceUrl ? "imported" : "manual",
      },
    }).$set;
    const slug = propertySlug(payload.name);
    for (let attempt = 0; attempt < 4; attempt++) {
      const publicId =
        attempt || /^[a-f0-9]{24}$/.test(slug) || slug.startsWith("locality-")
          ? `property-${slug}-${randomUUID().slice(0, 8)}`
          : slug;
      try {
        const created = await db.connection.transaction(async (tx) => {
          await checkZone(db, tx, payload.zone);
          const property = (
            await db.properties.create(
              [
                {
                  ...values,
                  publicId,
                  state: "Draft",
                  createdAt: new Date(),
                  updatedAt: new Date(),
                },
              ],
              { session: tx },
            )
          )[0]!;
          await auditProperty(db, tx, res, "create", property._id, Object.keys(values));
          return property.toObject();
        });
        sendData(res, created);
        return;
      } catch (error) {
        const duplicate = error as { code?: number; keyPattern?: { publicId?: number } };
        if (duplicate.code !== 11000 || !duplicate.keyPattern?.publicId) throw error;
      }
    }
    throw new HttpError("CONFLICT", "Could not allocate a property ID. Try again.");
  });
  router.patch(
    "/properties/:id",
    authenticateCompany,
    permit("properties.edit"),
    async (req, res) => {
      const db = await database();
      const id = propertyIdParam(req);
      const { revision, ...payload } = requirePropertyInput(
        propertyInput.partial().extend({ revision: propertyRevision }),
        req.body,
      );
      const property = await db.connection.transaction(async (tx) => {
        const current = await db.properties
          .findOne({ _id: id, ...editable, revision })
          .session(tx)
          .lean<PropertyRow | null>();
        if (!current)
          throw new HttpError(
            "CONFLICT",
            "Reload the property. Only current drafts can be edited.",
          );
        if (payload.zone !== current.zone) await checkZone(db, tx, payload.zone);
        const { photos, ...values } = payload;
        const actorId = String(authenticated(res).user._id);
        const gallery =
          photos &&
          (await Promise.all(
            photos.map(async ({ assetKey, alt, rightsConfirmed }) => {
              const existing = current.photos.find((photo) => photo.assetKey === assetKey);
              if (existing) return { ...existing, alt };
              if (!rightsConfirmed || !isStagedFor(assetKey, id, actorId)) {
                throw new HttpError(
                  "INVALID_BODY",
                  "Upload this image for this property and confirm publication rights.",
                );
              }
              await readPropertyImage(media, assetKey);
              return {
                origin: "uploaded",
                assetKey,
                alt,
                rightsConfirmedByUserId: actorId,
                rightsConfirmedAt: new Date(),
              };
            }),
          ));
        const changed = propertyChanges({
          ...values,
          ...(gallery && { photos: gallery }),
          ...(current.verification?.origin === "manual" && {
            verification: { origin: "manual" },
          }),
        });
        const row = await db.properties
          .findOneAndUpdate(
            { _id: id, ...editable, revision },
            { ...changed, $inc: { revision: 1 } },
            { returnDocument: "after", session: tx, runValidators: true },
          )
          .setOptions({ useBigInt64: true })
          .lean();
        if (!row) throw new HttpError("CONFLICT");
        await auditProperty(db, tx, res, "edit", row._id, Object.keys(payload));
        return row;
      });
      sendData(res, property);
    },
  );

  let nextCleanup = 0;
  const activeUploads = new Set<string>();
  router.post(
    "/staff/properties/:id/photos",
    authenticateCompany,
    permit("properties.edit"),
    raw({ type: ["image/jpeg", "image/png", "image/webp"], limit: maxPhotoBytes, inflate: false }),
    async (req, res) => {
      const db = await database();
      const id = propertyIdParam(req);
      if (!(await db.properties.exists({ _id: id, ...editable }))) throw new HttpError("CONFLICT");
      const actorId = String(authenticated(res).user._id);
      const uploadScope = `${id}:${actorId}`;
      if (activeUploads.has(uploadScope) || activeUploads.size >= 4) {
        throw new HttpError("RATE_LIMITED", "Wait for the current image upload to finish.");
      }
      activeUploads.add(uploadScope);
      try {
        if (Date.now() >= nextCleanup) {
          nextCleanup = Date.now() + 60 * 60 * 1000;
          await cleanPropertyMedia(media, async (key) =>
            Boolean(await db.properties.exists({ "photos.assetKey": key })),
          ).catch(() => console.warn("Property media cleanup failed"));
        }
        let count = 0;
        for await (const key of media.list()) {
          if (isStagedFor(key, id, actorId) && ++count >= 40) throw new HttpError("RATE_LIMITED");
        }
        const bytes = await encodePropertyImage(req.body as Buffer, req.get("content-type") ?? "");
        const assetKey = uploadAssetKey(id, actorId);
        await media.write(assetKey, bytes);
        sendData(res, { assetKey });
      } finally {
        activeUploads.delete(uploadScope);
      }
    },
  );
  router.get(
    "/staff/properties/:id/photos/:key",
    authenticateCompany,
    permit("properties.view"),
    async (req, res) => {
      const id = propertyIdParam(req);
      const db = await database();
      const key = input(z.string(), req.params.key);
      const property = await db.properties
        .findOne({ _id: id, archived: false })
        .lean<PropertyRow | null>();
      if (
        !property ||
        !(
          property.photos.some((photo) => photo.origin === "uploaded" && photo.assetKey === key) ||
          (property.state === "Draft" && isStagedFor(key, id, String(authenticated(res).user._id)))
        )
      ) {
        throw new HttpError("NOT_FOUND");
      }
      res
        .set("Cross-Origin-Resource-Policy", "cross-origin")
        .type("webp")
        .send(await readPropertyImage(media, key));
    },
  );

  const trustedHosts = new Set(
    (process.env["XPLORE_PROPERTY_SOURCE_HOSTS"] ?? "gharpayy.com,www.gharpayy.com")
      .split(",")
      .map((host) => host.trim().toLowerCase()),
  );
  const trustedSource = (value?: string) =>
    Boolean(
      value && httpsSource.safeParse(value).success && trustedHosts.has(new URL(value).hostname),
    );
  const checkedDate = (value?: string) =>
    Boolean(value && z.iso.date().safeParse(value).success && value <= businessToday());
  for (const [action, permission] of [
    ["review", "properties.review"],
    ["publish", "properties.publish"],
    ["return-to-draft", "properties.publish"],
    ["archive", "properties.archive"],
  ] as const) {
    router.post(
      `/properties/:id/${action}`,
      authenticateCompany,
      permit(permission),
      async (req, res) => {
        const db = await database();
        const id = propertyIdParam(req);
        const { revision, approveUploadedPhotos } = input(
          z.strictObject({
            revision: propertyRevision,
            approveUploadedPhotos: z.literal(true).optional(),
          }),
          req.body,
        );
        const states = {
          review: ["Draft"],
          publish: ["Review"],
          "return-to-draft": ["Review", "Published"],
          archive: ["Draft", "Review", "Published"],
        };
        const selector = { _id: id, revision, archived: false, state: { $in: states[action] } };
        const property = await db.connection.transaction(async (tx) => {
          const current = await db.properties
            .findOne(selector)
            .session(tx)
            .lean<PropertyRow | null>();
          if (!current)
            throw new HttpError(
              "CONFLICT",
              "Reload the property. Its state or revision has changed.",
            );
          const values: Record<string, unknown> = {};
          if (action === "review") values["state"] = "Review";
          if (action === "return-to-draft") {
            values["state"] = "Draft";
            values["publishedAt"] = null;
            values["verification"] = current.verification?.origin
              ? { origin: current.verification.origin }
              : null;
          }
          if (action === "publish") {
            const origin =
              current.verification?.origin ?? (current.sourceUrl ? "imported" : "manual");
            const importedInvalid =
              origin === "imported" &&
              (!trustedSource(current.sourceUrl) ||
                !checkedDate(current.retrievedOn) ||
                current.provenance.some(
                  (entry) => !trustedSource(entry.sourceUrl) || !checkedDate(entry.checkedOn),
                ));
            if (importedInvalid) {
              throw new HttpError(
                "INVALID_BODY",
                "Publication requires a trusted property source and valid evidence dates.",
              );
            }
            if (origin === "manual") {
              values["verification"] = {
                origin: "manual",
                verifiedByUserId: authenticated(res).user._id,
                verifiedAt: new Date(),
              };
            }
            const now = new Date();
            values["photos"] = await Promise.all(
              current.photos.map(async (photo) => {
                if (photo.origin === "uploaded") {
                  if (
                    !photo.rightsConfirmedAt ||
                    !photo.rightsConfirmedByUserId ||
                    (!photo.approvedAt && !approveUploadedPhotos)
                  ) {
                    throw new HttpError(
                      "INVALID_BODY",
                      "Confirm approval of the uploaded property images before publishing.",
                    );
                  }
                  await readPropertyImage(media, photo.assetKey);
                  return photo.approvedAt
                    ? photo
                    : {
                        ...photo,
                        approvedAt: now,
                        approvedByUserId: authenticated(res).user._id,
                      };
                }
                const { origin: _origin, ...sourced } = photo;
                if (
                  !sourcedPhoto.safeParse(sourced).success ||
                  !trustedSource(photo.sourceUrl) ||
                  !checkedDate(photo.verifiedOn) ||
                  !photo.assetKey.startsWith(`${current.publicId}/`)
                ) {
                  throw new HttpError(
                    "INVALID_BODY",
                    "A sourced photo is missing valid property-specific evidence.",
                  );
                }
                return photo;
              }),
            );
            values["state"] = "Published";
            values["publishedAt"] = now;
          }
          if (action === "archive") {
            const units = await db.units
              .find({ propertyId: id })
              .select("_id archived")
              .session(tx)
              .lean();
            const unitId = { $in: units.map((unit) => unit._id) };
            const dependency =
              units.some((unit) => !unit.archived) ||
              (await db.bookings
                .exists({ unitId, archived: false, status: { $in: ["Confirmed", "Checked-in"] } })
                .session(tx)) ||
              (await db.quotes
                .exists({
                  unitId,
                  archived: false,
                  checkOut: { $gte: businessToday() },
                  status: { $in: ["Draft", "Approved", "Shared"] },
                })
                .session(tx)) ||
              (await db.property_ownerships
                .exists({ propertyId: id, archived: false, accessStatus: "Active" })
                .session(tx)) ||
              (await db.enquiries
                .exists({
                  propertyId: id,
                  archived: false,
                  stage: { $nin: ["Checked-out", "Lost"] },
                })
                .session(tx)) ||
              (await db.cohorts
                .exists({
                  propertyId: id,
                  archived: false,
                  checkOut: { $gte: businessToday() },
                  approval: { $in: ["Requested", "Approved"] },
                })
                .session(tx));
            if (dependency)
              throw new HttpError(
                "CONFLICT",
                "Resolve this property's active dependencies before archiving.",
              );
            values["archived"] = true;
          }
          const row = await db.properties
            .findOneAndUpdate(
              selector,
              {
                ...propertyChanges(values),
                $inc: { revision: 1 },
              },
              { returnDocument: "after", session: tx, runValidators: true },
            )
            .setOptions({ useBigInt64: true })
            .lean();
          if (!row) throw new HttpError("CONFLICT");
          await auditProperty(db, tx, res, action, row._id, Object.keys(values));
          return row;
        });
        sendData(res, property);
      },
    );
  }
  router.post("/units", authenticateCompany, permit("units.create"), async (req, res) => {
    const db = await database();
    const payload = input(unitInput, req.body);
    if (payload.kind === "Bed" && payload.capacity !== 1) throw new HttpError("INVALID_BODY");
    const created = await db.connection.transaction(async (tx) => {
      if (payload.kind === "Bed" && payload.parentUnitId) {
        const parent = await db.units
          .exists({
            _id: payload.parentUnitId,
            propertyId: payload.propertyId,
            kind: "Room",
            archived: false,
          })
          .session(tx);
        if (!parent) throw new HttpError("INVALID_BODY");
      }
      await guardPropertyDependency(db, tx, res, payload.propertyId, "units");
      const [unit] = await db.units.create(
        [{ ...payload, createdAt: new Date(), updatedAt: new Date() }],
        { session: tx },
      );
      return unit;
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
        ownerUserId: idInput,
      }),
      req.body,
    );
    const created = await db.connection.transaction(async (tx) => {
      await authorizeWrite(db, req, tx, "ownership.manage");
      const [property, owner, conflict] = await Promise.all([
        db.properties.findOne({ _id: payload.propertyId, archived: false }).session(tx).lean(),
        db.users
          .findOne({ _id: payload.ownerUserId, role: "Property Owner", status: "Active" })
          .session(tx)
          .lean(),
        db.property_ownerships
          .findOne({
            propertyId: payload.propertyId,
            ownerUserId: payload.ownerUserId,
            archived: false,
          })
          .session(tx)
          .lean(),
      ]);
      if (!property || !owner) throw new HttpError("INVALID_BODY");
      if (conflict) throw new HttpError("CONFLICT");
      const now = new Date();
      const [row] = await db.property_ownerships.create(
        [
          {
            ...payload,
            onboardingAlias: owner.displayName,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session: tx },
      );
      if (!row) throw new HttpError("CONFLICT");
      await db.audit_events.create(
        [audited(res, "ownership.create", "property_ownerships", row._id)],
        { session: tx },
      );
      return row;
    }).catch(rethrowDuplicate);
    sendData(res, created);
  });
  // Only active Property Owner accounts may be assigned.
  router.get(
    "/ownerships/owner-candidates",
    authenticateCompany,
    permit("ownership.manage"),
    async (req, res) => {
      const db = await database();
      const query = input(
        z.object({
          search: z.string().max(100).optional(),
          page: z.coerce.number().int().min(1).max(1000).default(1),
          ids: z
            .string()
            .max(25 * 25)
            .transform((value) => value.split(",").filter(Boolean))
            .pipe(z.array(idInput).max(25))
            .optional(),
        }),
        req.query,
      );
      const pattern = query.search?.trim() && new RegExp(escapeRegex(query.search.trim()), "i");
      const rows = await db.users
        .find({
          role: "Property Owner",
          status: "Active",
          ...(pattern && { $or: [{ email: pattern }, { displayName: pattern }, { mobile: pattern }] }),
          ...(query.ids && { _id: { $in: query.ids } }),
        })
        .select({ displayName: 1, email: 1, mobile: 1, status: 1 })
        .sort({ displayName: 1, _id: 1 })
        .skip((query.page - 1) * 25)
        .limit(26)
        .lean();
      sendData(res, {
        owners: rows.slice(0, 25).map((row) => ({
          id: String(row._id),
          displayName: row.displayName,
          email: row.email,
          ...(row.mobile && { mobile: row.mobile }),
          status: row.status,
        })),
        hasMore: rows.length > 25,
      });
    },
  );
  // Linking sets ownerUserId only; access still needs the checks and a separate grant. A record
  // with active access must be revoked before its owner can change.
  router.post(
    "/ownerships/:id/link",
    authenticateCompany,
    permit("ownership.manage"),
    async (req, res) => {
      if (!idInput.safeParse(req.params.id).success) throw new HttpError("NOT_FOUND");
      const { ownerUserId } = input(z.strictObject({ ownerUserId: idInput }), req.body);
      const db = await database();
      const row = await db.connection.transaction(async (tx) => {
        await authorizeWrite(db, req, tx, "ownership.manage");
        const owner = await db.users
          .findOne({ _id: ownerUserId, role: "Property Owner", status: { $ne: "Inactive" } })
          .session(tx)
          .lean();
        if (!owner) throw new HttpError("INVALID_BODY");
        const record = await db.property_ownerships
          .findOne({ _id: req.params.id, archived: false })
          .session(tx)
          .lean();
        if (!record) throw new HttpError("NOT_FOUND");
        if (record.accessStatus === "Active") throw new HttpError("CONFLICT");
        const updated = await db.property_ownerships
          .findOneAndUpdate(
            { _id: record._id, revision: record.revision, accessStatus: { $ne: "Active" } },
            { $set: { ownerUserId: owner._id, updatedAt: new Date() }, $inc: { revision: 1 } },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!updated) throw new HttpError("CONFLICT");
        await db.audit_events.create(
          [audited(res, "ownership.link", "property_ownerships", record._id)],
          { session: tx },
        );
        return updated;
      }).catch(rethrowDuplicate);
      sendData(res, row);
    },
  );
  router.post(
    "/ownerships/:id/unlink",
    authenticateCompany,
    permit("ownership.manage"),
    async (req, res) => {
      if (!idInput.safeParse(req.params.id).success) throw new HttpError("NOT_FOUND");
      const db = await database();
      const row = await db.connection.transaction(async (tx) => {
        await authorizeWrite(db, req, tx, "ownership.manage");
        const record = await db.property_ownerships
          .findOne({ _id: req.params.id, archived: false })
          .session(tx)
          .lean();
        if (!record) throw new HttpError("NOT_FOUND");
        if (record.accessStatus === "Active" || !record.ownerUserId)
          throw new HttpError("CONFLICT");
        const updated = await db.property_ownerships
          .findOneAndUpdate(
            { _id: record._id, revision: record.revision, accessStatus: { $ne: "Active" } },
            { $unset: { ownerUserId: 1 }, $set: { updatedAt: new Date() }, $inc: { revision: 1 } },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!updated) throw new HttpError("CONFLICT");
        await db.audit_events.create(
          [audited(res, "ownership.unlink", "property_ownerships", record._id)],
          { session: tx },
        );
        return updated;
      });
      sendData(res, row);
    },
  );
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
      if (!idInput.safeParse(req.params.id).success) throw new HttpError("NOT_FOUND");
      // The edit and its audit event commit together, like link and unlink.
      const updated = await db.connection.transaction(async (tx) => {
        await authorizeWrite(db, req, tx, "ownership.manage");
        const row = await db.property_ownerships
          .findOneAndUpdate(
            { _id: req.params.id, archived: false },
            { $set: { ...payload, updatedAt: new Date() }, $inc: { revision: 1 } },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!row) throw new HttpError("NOT_FOUND");
        await db.audit_events.create(
          [audited(res, "ownership.update", "property_ownerships", row._id)],
          { session: tx },
        );
        return row;
      });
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
      const updated = await db.connection.transaction(async (tx) => {
        const row = await db.property_ownerships
          .findOneAndUpdate(
            { _id: req.params.id, archived: false, accessStatus: { $ne: "Active" } },
            { $set: { checks: payload, onboardingStatus, updatedAt: new Date() }, $inc: { revision: 1 } },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!row) throw new HttpError("CONFLICT");
        await db.audit_events.create(
          [audited(res, "ownership.verify", "property_ownerships", row._id)],
          { session: tx },
        );
        return row;
      });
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
      const updated = await db.connection.transaction(async (tx) => {
        const record = await db.property_ownerships
          .findOne({ _id: req.params.id, archived: false })
          .session(tx);
        const checks = record?.checks as
          | { agreement?: boolean; identity?: boolean; photos?: boolean; terms?: boolean }
          | undefined;
        if (
          !record?.ownerUserId ||
          !checks?.agreement ||
          !checks.identity ||
          !checks.photos ||
          !checks.terms
        ) {
          throw new HttpError("INVALID_BODY");
        }
        const owner = await db.users
          .exists({
            _id: record.ownerUserId,
            role: "Property Owner",
            status: "Active",
          })
          .session(tx);
        if (!owner) throw new HttpError("INVALID_BODY");
        const property = await db.properties
          .findOne({ _id: record.propertyId, archived: false, state: "Published" })
          .session(tx)
          .select("_id")
          .lean();
        if (!property) throw new HttpError("INVALID_BODY");
        await guardPropertyDependency(db, tx, res, record.propertyId, "property_ownerships");
        const granted = await db.property_ownerships
          .findOneAndUpdate(
            { _id: record._id, revision: record.revision, archived: false },
            {
              $set: { accessStatus: "Active", grantedByUserId: actor._id, grantedAt: new Date() },
              $inc: { revision: 1 },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!granted) throw new HttpError("CONFLICT");
        await db.audit_events.create(
          [audited(res, "ownership.grant", "property_ownerships", granted._id)],
          { session: tx },
        );
        return granted;
      }).catch(rethrowDuplicate);
      if (!updated) throw new HttpError("CONFLICT");
      sendData(res, updated);
    },
  );
  router.post(
    "/ownerships/:id/revoke",
    authenticateCompany,
    permit("ownership.revoke"),
    async (req, res) => {
      const db = await database();
      const updated = await db.connection.transaction(async (tx) => {
        const row = await db.property_ownerships.findOneAndUpdate(
          { _id: req.params.id, archived: false, accessStatus: "Active" },
          { $set: { accessStatus: "Revoked", revokedAt: new Date() }, $inc: { revision: 1 } },
          { returnDocument: "after", session: tx },
        ).lean();
        if (!row) throw new HttpError("NOT_FOUND");
        await db.audit_events.create(
          [audited(res, "ownership.revoke", "property_ownerships", row._id)],
          { session: tx },
        );
        return row;
      });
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
  const packageNights = [5, 7, 14, 21, 28] as const;
  const rateRuleInput = z
    .strictObject({
      unitId: idInput,
      from: businessDay,
      to: businessDay,
      validUntil: businessDay,
      kind: z.enum(["Base", "Weekday", "Weekend", "Seasonal"]),
      nightlyPaise: z.coerce.bigint().nonnegative().optional(),
      packages: z
        .array(
          z.strictObject({
            nights: z
              .number()
              .int()
              .refine((n) => packageNights.some((x) => x === n)),
            amountPaise: z.coerce.bigint().nonnegative(),
          }),
        )
        .max(packageNights.length)
        .default([]),
      depositPaise: z.coerce.bigint().nonnegative(),
      maintenancePaise: z.coerce.bigint().nonnegative(),
      foodPaise: z.coerce.bigint().nonnegative(),
      feesPaise: z.coerce.bigint().nonnegative(),
      maxDiscountPaise: z.coerce.bigint().nonnegative(),
      source: z.string().trim().min(1).max(200),
      replacesRateRuleId: idInput.optional(),
    })
    .superRefine((v, ctx) => {
      if (!(v.from < v.to && v.to <= v.validUntil))
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "Ordered effective dates required.",
        });
      if (new Set(v.packages.map((p) => p.nights)).size !== v.packages.length)
        ctx.addIssue({ code: "custom", path: ["packages"], message: "Duplicate package nights." });
      if (v.packages.length && v.kind !== "Base")
        ctx.addIssue({ code: "custom", path: ["packages"], message: "Packages are Base only." });
      if (v.nightlyPaise === undefined && !v.packages.length)
        ctx.addIssue({ code: "custom", path: ["nightlyPaise"], message: "Rate amount required." });
    });
  /** Same-unit, same-kind rules whose effective range overlaps, other than the listed ids. */
  function overlappingRule(
    db: any,
    rule: { unitId: unknown; kind: string; from: string; to: string },
    exclude: unknown[],
    tx?: ClientSession,
  ) {
    return db.rate_rules
      .findOne({
        unitId: rule.unitId,
        archived: false,
        kind: rule.kind,
        from: { $lt: rule.to },
        to: { $gt: rule.from },
        _id: { $nin: exclude },
      })
      .session(tx ?? null)
      .lean();
  }
  router.post("/rate-rules", authenticateCompany, permit("rate_rules.manage"), async (req, res) => {
    const payload = input(rateRuleInput, req.body);
    const db = (await database()) as any;
    if (!(await db.units.exists({ _id: payload.unitId, archived: false })))
      throw new HttpError("CONFLICT");
    if (payload.replacesRateRuleId) {
      // A replacement supersedes one approved, live predecessor of the same unit and kind.
      const predecessor = await db.rate_rules
        .findOne({
          _id: payload.replacesRateRuleId,
          unitId: payload.unitId,
          kind: payload.kind,
          archived: false,
          approvedAt: { $exists: true },
        })
        .lean();
      if (!predecessor) throw new HttpError("CONFLICT");
      const pending = await db.rate_rules.exists({
        replacesRateRuleId: predecessor._id,
        archived: false,
        approvedAt: { $exists: false },
      });
      if (pending) throw new HttpError("CONFLICT");
    }
    if (
      await overlappingRule(
        db,
        payload,
        payload.replacesRateRuleId ? [payload.replacesRateRuleId] : [],
      )
    )
      throw new HttpError("CONFLICT");
    const [row] = await db.rate_rules.create([
      { ...payload, archived: false, revision: 1, createdAt: new Date(), updatedAt: new Date() },
    ]);
    await db.audit_events.create(audited(res, "rate_rule.create", "rate_rules", row._id));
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
    const term = query.search?.trim();
    if (term) {
      // Company roles (Super Admin and Staff) may see guest names and contact numbers (D3), so
      // those fields are searchable here; the dedupe key and digests stay hidden.
      const pattern = new RegExp(escapeRegex(term), "i");
      filter.$or = [
        { alias: pattern },
        { "contact.name": pattern },
        { "contact.phoneE164": pattern },
        { kind: pattern },
        { channel: pattern },
        { campaign: pattern },
        { stage: pattern },
        ...(idInput.safeParse(term).success ? [{ _id: term }] : []),
      ];
    }
    const rows = await db.enquiries
      .find(filter)
      .select(guestContact)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * 25)
      .limit(26)
      .lean();
    sendData(res, { enquiries: rows.slice(0, 25), hasMore: rows.length > 25 });
  });
  router.get("/staff/enquiries/:id", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.view")) throw new HttpError("FORBIDDEN");
    const db = (await database()) as any;
    const filter: any = { _id: req.params.id, archived: false };
    const row = await db.enquiries.findOne(filter).select(guestContact).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    sendData(res, row);
  });
  router.patch("/staff/enquiries/:id", authenticateCompany, async (req, res) => {
    const auth = authenticated(res);
    const actor = principal(auth);
    if (!hasPermission(actor, "enquiries.manage")) throw new HttpError("FORBIDDEN");
    const changes = input(
      z.strictObject({
        // Alias is required and never returned; an empty value would erase it silently.
        alias: z.string().trim().min(1).max(120).optional(),
        assigneeId: idInput.nullable().optional(),
        propertyId: idInput.nullable().optional(),
        reason: z.string().max(500).optional(),
      }),
      req.body,
    );
    const db = (await database()) as any;
    if (
      changes.assigneeId &&
      !(await db.users.exists({
        _id: changes.assigneeId,
        status: "Active",
        role: { $in: [...companyRoles] },
      }))
    )
      throw new HttpError("INVALID_BODY");
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      if (changes.propertyId) {
        await guardPropertyDependency(db, tx, res, changes.propertyId, "enquiries");
      }
      const updated = await db.enquiries
        .findOneAndUpdate(
          { _id: req.params.id, archived: false },
          { $set: changes, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
          { returnDocument: "after", session: tx },
        )
        .lean();
      if (!updated) throw new HttpError("NOT_FOUND");
      await db.audit_events.create([audited(res, "enquiry.update", "enquiries", updated._id)], {
        session: tx,
      });
      return updated;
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
        kind: z.enum(["Base", "Weekday", "Weekend", "Seasonal"]).optional(),
        includeArchived: z.enum(["true", "false"]).default("false"),
        page: z.coerce.number().int().min(1).default(1),
      }),
      req.query,
    );
    const db = (await database()) as any;
    sendData(
      res,
      await db.rate_rules
        .find({
          ...(q.includeArchived === "true" ? {} : { archived: false }),
          ...(q.unitId && { unitId: q.unitId }),
          ...(q.kind && { kind: q.kind }),
        })
        .sort({ from: 1, _id: 1 })
        .skip((q.page - 1) * 100)
        .limit(100)
        .lean(),
    );
  });
  router.post(
    "/rate-rules/:id/approve",
    authenticateCompany,
    permit("rate_rules.approve"),
    async (req, res) => {
      const auth = authenticated(res);
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: ClientSession) => {
        const draft = await db.rate_rules
          .findOne({ _id: req.params.id, archived: false, approvedAt: { $exists: false } })
          .session(tx)
          .lean();
        if (!draft) throw new HttpError("CONFLICT");
        if (draft.replacesRateRuleId) {
          // Approval retires the predecessor; it stays stored for historical offers.
          const retired = await db.rate_rules.updateOne(
            {
              _id: draft.replacesRateRuleId,
              unitId: draft.unitId,
              kind: draft.kind,
              archived: false,
              approvedAt: { $exists: true },
            },
            { $set: { archived: true }, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
            { session: tx },
          );
          if (!retired.modifiedCount) throw new HttpError("CONFLICT");
          await db.audit_events.create(
            [audited(res, "rate_rule.replace", "rate_rules", draft.replacesRateRuleId)],
            { session: tx },
          );
        }
        if (await overlappingRule(db, draft, [draft._id], tx)) throw new HttpError("CONFLICT");
        const approved = await db.rate_rules
          .findOneAndUpdate(
            { _id: draft._id, revision: draft.revision, approvedAt: { $exists: false } },
            {
              $set: { approvedBy: auth.user._id, approvedAt: new Date() },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!approved) throw new HttpError("CONFLICT");
        await db.audit_events.create([audited(res, "rate_rule.approve", "rate_rules", draft._id)], {
          session: tx,
        });
        return approved;
      });
      sendData(res, row);
    },
  );
  type Basis = "Nightly" | "Package" | "Custom";
  const ratePriority: Record<string, number> = { Base: 0, Weekday: 1, Weekend: 2, Seasonal: 3 };
  /**
   * Authoritative stay pricing, mirroring the approved pricing domain: per night the
   * applicable approved rule wins by Seasonal > Weekend/Weekday > Base; packages come from a
   * Base rule covering the whole stay; rules past validUntil (business today) are unusable.
   * Returns null when approved pricing does not cover the stay.
   */
  async function priceStay(
    db: any,
    unitId: unknown,
    checkIn: string,
    checkOut: string,
    quantity: number,
    basis: Basis,
    tx?: ClientSession,
  ) {
    const days = stayDays(checkIn, checkOut);
    if (!days.length || days.length > 28) return null;
    const rules: any[] = await db.rate_rules
      .find({
        unitId,
        archived: false,
        approvedAt: { $exists: true },
        validUntil: { $gte: businessToday() },
        from: { $lt: checkOut },
        to: { $gt: checkIn },
      })
      .sort({ _id: 1 })
      .session(tx ?? null)
      .lean();
    const covering = (r: any) => r.kind === "Base" && r.from <= checkIn && r.to >= checkOut;
    const q = BigInt(quantity);
    let rent = 0n;
    const used: { rule: any; from: string; to: string; amount: bigint; packageNights?: number }[] =
      [];
    if (basis === "Package") {
      const rule = rules.find(
        (r) => covering(r) && (r.packages ?? []).some((p: any) => p.nights === days.length),
      );
      if (!rule) return null;
      const amount = BigInt(rule.packages.find((p: any) => p.nights === days.length).amountPaise);
      used.push({ rule, from: checkIn, to: checkOut, amount, packageNights: days.length });
      rent = amount * q;
    } else {
      for (const date of days) {
        const weekend = [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
        const rule = rules
          .filter(
            (r) =>
              r.from <= date &&
              r.to > date &&
              (r.kind === "Base" ||
                r.kind === "Seasonal" ||
                r.kind === (weekend ? "Weekend" : "Weekday")),
          )
          .sort((a, b) => ratePriority[b.kind]! - ratePriority[a.kind]!)[0];
        if (!rule || rule.nightlyPaise === undefined || rule.nightlyPaise === null) return null;
        const amount = BigInt(rule.nightlyPaise);
        const next = stayDays(date, checkOut)[1] ?? checkOut;
        const segment = used.find((u) => String(u.rule._id) === String(rule._id));
        if (segment) segment.to = next;
        else used.push({ rule, from: date, to: next, amount });
        rent += amount * q;
      }
    }
    const base = rules.find(covering) ?? used[0]?.rule;
    if (!base) return null;
    const scaled = (field: string) => BigInt(base[field] ?? 0) * q;
    return {
      nights: days.length,
      rentPaise: rent,
      appliedRates: used.map((u) => ({
        rateRuleId: String(u.rule._id),
        from: u.from,
        to: u.to,
        kind: u.rule.kind as "Base" | "Weekday" | "Weekend" | "Seasonal",
        amountPaise: u.amount,
        ...(u.packageNights !== undefined && { packageNights: u.packageNights }),
        source: String(u.rule.source ?? ""),
      })),
      depositPaise: scaled("depositPaise"),
      maintenancePaise: scaled("maintenancePaise"),
      foodPaise: scaled("foodPaise"),
      feesPaise: scaled("feesPaise"),
      maxDiscountPaise: scaled("maxDiscountPaise"),
    };
  }
  router.get(
    "/rate-rules/calculate",
    authenticateCompany,
    permit("rate_rules.view"),
    async (req, res) => {
      const q = input(
        z.object({
          unitId: idInput,
          day: businessDay,
          nights: z.coerce.number().int().min(1).max(28),
          quantity: z.coerce.number().int().min(1).max(50).default(1),
          basis: z.enum(["Nightly", "Package"]).default("Nightly"),
        }),
        req.query,
      );
      const checkOut = new Date(`${q.day}T00:00:00Z`);
      checkOut.setUTCDate(checkOut.getUTCDate() + q.nights);
      const db = (await database()) as any;
      const priced = await priceStay(
        db,
        q.unitId,
        q.day,
        checkOut.toISOString().slice(0, 10),
        q.quantity,
        q.basis,
      );
      if (!priced) throw new HttpError("NOT_FOUND");
      sendData(res, {
        ...priced,
        rateRuleId: priced.appliedRates[0]?.rateRuleId,
        amountPaise: priced.rentPaise,
        checkIn: q.day,
        checkOut: checkOut.toISOString().slice(0, 10),
        quantity: q.quantity,
        basis: q.basis,
      });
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
        checkIn: businessDay,
        checkOut: businessDay,
        quantity: z.number().int().min(1).max(50),
        expiresAt: z.coerce.date(),
        snapshot: offerSnapshot,
      }),
      req.body,
    );
    if (p.checkIn >= p.checkOut || p.expiresAt.getTime() <= Date.now())
      throw new HttpError("INVALID_BODY");
    const actor = principal(authenticated(res));
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      // Operations on one transaction session must run sequentially.
      const enquiry = await db.enquiries
        .findOne({ _id: p.enquiryId, archived: false })
        .session(tx)
        .lean();
      const unit = await db.units.findOne({ _id: p.unitId, archived: false }).session(tx).lean();
      if (!enquiry || !unit || p.quantity > unit.capacity) throw new HttpError("CONFLICT");
      const checkedSnapshot = reconcileOffer(p.snapshot);
      await validateAppliedRates(db, checkedSnapshot, p, actor, tx);
      const n = await nextNumber(db, "quote", tx);
      const [created] = await db.quotes.insertMany(
        [
          {
            ...p,
            snapshot: checkedSnapshot,
            seriesNumber: `Q-${n}`,
            version: 1,
            archived: false,
            status: "Draft",
            revision: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
        ],
        { session: tx },
      );
      await db.audit_events.create([audited(res, "quote.create", "quotes", created._id)], {
        session: tx,
      });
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
    permit("quotes.approve"),
    async (req, res) => {
      const auth = authenticated(res);
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: ClientSession) => {
        const draft = await db.quotes
          .findOne({
            _id: req.params.id,
            status: "Draft",
            archived: false,
            expiresAt: { $gt: new Date() },
          })
          .session(tx)
          .lean();
        if (!draft) throw new HttpError("CONFLICT");
        // Re-verify the stored snapshot: pricing may have been replaced or expired since drafting.
        const snapshot = reconcileOffer(storedSnapshot(draft.snapshot));
        await validateAppliedRates(db, snapshot, draft, principal(auth), tx);
        const approved = await db.quotes
          .findOneAndUpdate(
            { _id: draft._id, status: "Draft", revision: draft.revision },
            {
              $set: { status: "Approved", approvedBy: auth.user._id, approvedAt: new Date() },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!approved) throw new HttpError("CONFLICT");
        await db.audit_events.create([audited(res, "quote.approve", "quotes", draft._id)], {
          session: tx,
        });
        return approved;
      });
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
    // Serialize every reservation touching one physical room (the room and its beds) on a
    // shared document: concurrent room and bed transactions now write-conflict, and the
    // retried transaction re-reads the committed overlap instead of both committing.
    const locked = await db.units.updateOne(
      { _id: unit.parentUnitId ?? unit._id, archived: false },
      { $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
      { session: tx },
    );
    if (!locked.matchedCount) throw new HttpError("CONFLICT");
    const related = [unit._id, ...(unit.parentUnitId ? [unit.parentUnitId] : [])];
    const siblingBeds = await db.units
      .find({ parentUnitId: unit._id, archived: false })
      .session(tx)
      .lean();
    if (unit.kind === "Room" && siblingBeds.some((bed: any) => bed.kind !== "Bed"))
      throw new HttpError("CONFLICT");
    related.push(...siblingBeds.map((bed: any) => bed._id));
    const days = stayDays(from, to);
    if (!days.length || quantity > unit.capacity) throw new HttpError("CONFLICT");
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
    const row = await db.connection
      .transaction(async (tx: any) => {
        const quote = await db.quotes
          .findOne({ _id: p.quoteId, ...eligibleQuote() })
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
              action: "booking.create",
              entityType: "bookings",
              entityId: created._id,
              outcome: "Succeeded",
            },
          ],
          { session: tx },
        );
        return created;
      })
      .catch(rethrowDuplicate);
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
    documentDate: businessDay,
    dueDate: businessDay,
    issuer: invoiceIssuerSchema,
  });
  /** A reservation matches a document's quote when it was confirmed from it or extended by it. */
  async function matchingBooking(db: any, quote: any, bookingId: string, tx?: ClientSession) {
    const booking = await db.bookings
      .findOne({
        _id: bookingId,
        archived: false,
        status: { $in: ["Confirmed", "Checked-in", "Checked-out"] },
      })
      .session(tx ?? null)
      .lean();
    if (!booking) return null;
    const direct = String(booking.quoteId) === String(quote._id);
    const extension =
      String(booking.enquiryId) === String(quote.enquiryId) &&
      String(booking.unitId) === String(quote.unitId) &&
      quote.checkIn >= booking.checkIn &&
      quote.checkOut <= booking.checkOut;
    return direct || extension ? booking : null;
  }
  router.post("/invoices", authenticateCompany, permit("finance.draft"), async (req, res) => {
    const payload = input(invoicePayload, req.body);
    if (payload.dueDate < payload.documentDate) throw new HttpError("INVALID_BODY");
    if (payload.kind === "Invoice" && !payload.bookingId) throw new HttpError("INVALID_BODY");
    const db = (await database()) as any;
    const row = await db.connection
      .transaction(async (tx: ClientSession) => {
        const quote = await db.quotes
          .findOne({ _id: payload.quoteId, ...eligibleQuote() })
          .session(tx)
          .lean();
        if (!quote) throw new HttpError("CONFLICT");
        if (payload.bookingId && !(await matchingBooking(db, quote, payload.bookingId, tx)))
          throw new HttpError("CONFLICT");
        // One non-void document per quote and kind (also enforced by a partial unique index).
        if (
          await db.invoices
            .exists({
              quoteId: quote._id,
              kind: payload.kind,
              status: { $in: ["Draft", "Issued"] },
            })
            .session(tx)
        )
          throw new HttpError("CONFLICT");
        // Amounts always come from the approved quote snapshot, never from the client.
        const snapshot = reconcileOffer(storedSnapshot(quote.snapshot));
        const [created] = await db.invoices.insertMany(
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
        await db.audit_events.create([audited(res, "invoice.create", "invoices", created._id)], {
          session: tx,
        });
        return created;
      })
      .catch(rethrowDuplicate);
    sendData(res, row);
  });
  router.get("/invoices", authenticateCompany, permit("finance.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.invoices.find({}).sort({ documentDate: -1, _id: -1 }).lean());
  });
  /** Authoritative balances from the append-only ledger, mirroring the approved ledger rules. */
  async function invoiceBalances(db: any, invoice: any, tx?: ClientSession) {
    const entries: any[] = await db.payments
      .find({ invoiceId: invoice._id })
      .sort({ businessDate: 1, _id: 1 })
      .session(tx ?? null)
      .lean();
    const sum = (kind: string, field: "chargePaise" | "depositPaise") =>
      entries
        .filter((e) => e.kind === kind)
        .reduce<bigint>((n, e) => n + BigInt(e[field] ?? 0), 0n);
    const max0 = (n: bigint) => (n > 0n ? n : 0n);
    const collectedCharge = sum("Collection", "chargePaise");
    const collectedDeposit = sum("Collection", "depositPaise");
    const refundedCharge = sum("Refund", "chargePaise");
    const returnedDeposit = sum("Refund", "depositPaise");
    const credited = sum("Credit", "chargePaise");
    const voided = invoice.status === "Void";
    const charges = BigInt(invoice.snapshot.chargesPaise ?? 0);
    const deposit = BigInt(invoice.snapshot.depositPaise ?? 0);
    const paid = collectedCharge - refundedCharge;
    const held = collectedDeposit - returnedDeposit;
    const adjusted = voided ? 0n : charges - credited;
    const chargeBalance = max0(adjusted - paid);
    const depositBalance = voided ? 0n : max0(deposit - collectedDeposit);
    // Refundable amounts per original collection (source-specific limits).
    const sources = entries
      .filter((e) => e.kind === "Collection")
      .map((e) => {
        const refunds = entries.filter(
          (r) => r.kind === "Refund" && String(r.originalPaymentId) === String(e._id),
        );
        const used = (f: "chargePaise" | "depositPaise") =>
          refunds.reduce<bigint>((n, r) => n + BigInt(r[f] ?? 0), 0n);
        return {
          paymentId: String(e._id),
          number: e.number,
          businessDate: e.businessDate,
          reference: e.reference,
          chargePaise: BigInt(e.chargePaise ?? 0),
          depositPaise: BigInt(e.depositPaise ?? 0),
          refundableChargePaise: BigInt(e.chargePaise ?? 0) - used("chargePaise"),
          refundableDepositPaise: BigInt(e.depositPaise ?? 0) - used("depositPaise"),
        };
      });
    return {
      entries,
      sources,
      totals: {
        chargesPaise: charges,
        taxPaise: BigInt(invoice.snapshot.taxPaise ?? 0),
        discountPaise: BigInt(invoice.snapshot.discountPaise ?? 0),
        depositPaise: deposit,
        totalPaise: BigInt(invoice.snapshot.totalPaise ?? 0),
        collectedChargePaise: collectedCharge,
        collectedDepositPaise: collectedDeposit,
        refundedChargePaise: refundedCharge,
        returnedDepositPaise: returnedDeposit,
        creditedPaise: credited,
        paidPaise: paid,
        heldDepositPaise: held,
        adjustedChargesPaise: adjusted,
        chargeBalancePaise: chargeBalance,
        depositBalancePaise: depositBalance,
        outstandingPaise: chargeBalance + depositBalance,
        // Charges can only be refunded once credits push collections above the adjusted charge.
        refundableChargePaise: max0(paid - adjusted),
        refundableDepositPaise: held,
      },
    };
  }
  router.get("/invoices/:id", authenticateCompany, permit("finance.view"), async (req, res) => {
    input(idInput, req.params.id);
    const db = (await database()) as any;
    const manage = hasPermission(principal(authenticated(res)), "finance.draft");
    const invoice = await db.invoices
      .findById(req.params.id)
      .select(manage ? "+issuer.gstin +issuer.address" : "")
      .lean();
    if (!invoice) throw new HttpError("NOT_FOUND");
    const { entries, sources, totals } = await invoiceBalances(db, invoice);
    sendData(res, {
      invoice,
      payments: entries,
      refundSources: sources,
      balances: totals,
      // Retained for existing readers.
      outstandingPaise: totals.outstandingPaise,
      heldDepositPaise: totals.heldDepositPaise,
    });
  });
  router.patch("/invoices/:id", authenticateCompany, permit("finance.draft"), async (req, res) => {
    const payload = input(
      z
        .strictObject({
          documentDate: businessDay.optional(),
          dueDate: businessDay.optional(),
          issuer: invoiceIssuerSchema.optional(),
        })
        .refine((v) => Object.keys(v).length > 0),
      req.body,
    );
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      const current = await db.invoices
        .findOne({ _id: req.params.id, status: "Draft" })
        .session(tx)
        .lean();
      if (!current) throw new HttpError("CONFLICT");
      const documentDate = payload.documentDate ?? current.documentDate;
      const dueDate = payload.dueDate ?? current.dueDate;
      if (dueDate < documentDate) throw new HttpError("INVALID_BODY");
      // Quote-derived identity and amounts are not editable.
      const updated = await db.invoices
        .findOneAndUpdate(
          { _id: current._id, status: "Draft", revision: current.revision },
          { $set: payload, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
          { returnDocument: "after", session: tx },
        )
        .lean();
      if (!updated) throw new HttpError("CONFLICT");
      await db.audit_events.create(
        [
          {
            ...audited(res, "invoice.update", "invoices", current._id),
            change: { fields: Object.keys(payload) },
          },
        ],
        { session: tx },
      );
      return updated;
    });
    sendData(res, row);
  });
  router.post(
    "/invoices/:id/issue",
    authenticateCompany,
    permit("finance.issue"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: ClientSession) => {
        const invoice = await db.invoices
          .findOne({ _id: req.params.id, status: "Draft" })
          .session(tx)
          .lean();
        if (!invoice || invoice.dueDate < invoice.documentDate) throw new HttpError("CONFLICT");
        if (
          invoice.kind === "Invoice" &&
          !(await db.bookings
            .exists({ _id: invoice.bookingId, status: { $ne: "Cancelled" } })
            .session(tx))
        )
          throw new HttpError("CONFLICT");
        const n = await nextNumber(db, invoice.kind === "Invoice" ? "invoice" : "proforma", tx);
        const updated = await db.invoices
          .findOneAndUpdate(
            { _id: invoice._id, status: "Draft", revision: invoice.revision },
            {
              $set: {
                status: "Issued",
                number: `${invoice.kind === "Invoice" ? "INV" : "PRO"}-${n}`,
                issuedAt: new Date(),
              },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx, overwriteImmutable: true },
          )
          .lean();
        if (!updated) throw new HttpError("CONFLICT");
        await db.audit_events.create([audited(res, "invoice.issue", "invoices", invoice._id)], {
          session: tx,
        });
        return updated;
      });
      sendData(res, row);
    },
  );
  router.post(
    "/invoices/:id/void",
    authenticateCompany,
    permit("finance.issue"),
    async (req, res) => {
      const p = input(z.strictObject({ reason: z.string().trim().min(1).max(500) }), req.body);
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: ClientSession) => {
        const current = await db.invoices
          .findOne({ _id: req.params.id, status: "Issued" })
          .session(tx)
          .lean();
        if (!current) throw new HttpError("CONFLICT");
        const { totals } = await invoiceBalances(db, current, tx);
        // Collected charges and held deposits must be refunded/credited first.
        if (totals.paidPaise !== 0n || totals.heldDepositPaise !== 0n)
          throw new HttpError("CONFLICT");
        const voided = await db.invoices
          .findOneAndUpdate(
            { _id: current._id, status: "Issued", revision: current.revision },
            {
              $set: { status: "Void", voidedAt: new Date(), voidReason: p.reason },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!voided) throw new HttpError("CONFLICT");
        await db.audit_events.create([audited(res, "invoice.void", "invoices", current._id)], {
          session: tx,
        });
        return voided;
      });
      sendData(res, row);
    },
  );
  const paymentPayload = z
    .strictObject({
      invoiceId: idInput,
      kind: z.enum(["Collection", "Refund", "Credit"]),
      businessDate: businessDay,
      chargePaise: z.coerce.bigint().nonnegative(),
      depositPaise: z.coerce.bigint().nonnegative(),
      method: z.enum(["Cash record", "Bank record", "Other record"]).optional(),
      reference: z.string().trim().min(1).max(200).optional(),
      referenceKey: z.string().trim().min(8).max(200).optional(),
      reason: z.string().trim().min(1).max(500).optional(),
      originalPaymentId: idInput.optional(),
    })
    .superRefine((v, ctx) => {
      const issue = (path: string) => ctx.addIssue({ code: "custom", path: [path], message: path });
      if (v.chargePaise + v.depositPaise <= 0n) issue("chargePaise");
      // Cash movements need a method and reference; credits are non-cash and charge-only.
      if (v.kind !== "Credit" && (!v.method || !v.reference)) issue("method");
      if (v.kind === "Credit" && (v.depositPaise !== 0n || v.method || v.originalPaymentId))
        issue("depositPaise");
      if (v.kind !== "Collection" && !v.reason) issue("reason");
      if (v.kind === "Refund" && !v.originalPaymentId) issue("originalPaymentId");
      if (v.kind === "Collection" && v.originalPaymentId) issue("originalPaymentId");
      if (v.referenceKey && !v.method) issue("referenceKey");
    });
  router.post("/payments", authenticateCompany, permit("finance.collect"), async (req, res) => {
    // Refunds and credits move money back to the guest: Super Admin only. Checked before the
    // body is parsed, so anything other than a plain collection is refused without the right.
    if (
      (req.body as { kind?: unknown } | undefined)?.kind !== "Collection" &&
      !hasPermission(principal(authenticated(res)), "finance.adjust")
    )
      throw new HttpError("FORBIDDEN");
    const payload = input(paymentPayload, req.body);
    if (payload.businessDate > businessToday()) throw new HttpError("INVALID_BODY");
    const db = (await database()) as any;
    const row = await db.connection
      .transaction(async (tx: ClientSession) => {
        if (payload.referenceKey) {
          // Idempotent replay: the same key returns the original entry only for the same
          // operation; a different operation under a reused key is rejected.
          const prior = await db.payments
            .findOne({
              method: payload.method,
              kind: payload.kind,
              referenceKey: payload.referenceKey,
            })
            .session(tx)
            .lean();
          if (prior) {
            const same =
              String(prior.invoiceId) === payload.invoiceId &&
              BigInt(prior.chargePaise) === payload.chargePaise &&
              BigInt(prior.depositPaise) === payload.depositPaise &&
              String(prior.originalPaymentId ?? "") === (payload.originalPaymentId ?? "");
            if (!same) throw new HttpError("CONFLICT");
            return prior;
          }
        }
        const invoice = await db.invoices
          .findOne({ _id: payload.invoiceId, status: "Issued", kind: "Invoice" })
          .session(tx)
          .lean();
        if (!invoice) throw new HttpError("CONFLICT");
        // Serialize ledger writes per invoice: concurrent entries write-conflict here and the
        // retried transaction recomputes limits from committed entries.
        const locked = await db.invoices.updateOne(
          { _id: invoice._id, status: "Issued", revision: invoice.revision },
          { $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
          { session: tx },
        );
        if (!locked.modifiedCount) throw new HttpError("CONFLICT");
        const { totals, sources } = await invoiceBalances(db, invoice, tx);
        if (
          payload.kind === "Collection" &&
          (payload.chargePaise > totals.chargeBalancePaise ||
            payload.depositPaise > totals.depositBalancePaise)
        )
          throw new HttpError("CONFLICT");
        if (payload.kind === "Refund") {
          const source = sources.find((x) => x.paymentId === payload.originalPaymentId);
          if (
            !source ||
            payload.chargePaise > source.refundableChargePaise ||
            payload.depositPaise > source.refundableDepositPaise ||
            payload.chargePaise > totals.refundableChargePaise ||
            payload.depositPaise > totals.refundableDepositPaise
          )
            throw new HttpError("CONFLICT");
        }
        if (payload.kind === "Credit" && payload.chargePaise > totals.adjustedChargesPaise)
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
              createdAt: new Date(),
              number: `${payload.kind === "Refund" ? "REF" : payload.kind === "Credit" ? "CN" : "RCPT"}-${n}`,
            },
          ],
          { session: tx },
        );
        await db.audit_events.create(
          [audited(res, `payment.${payload.kind.toLowerCase()}`, "payments", created._id)],
          { session: tx },
        );
        return created;
      })
      .catch(rethrowDuplicate);
    sendData(res, row);
  });
  router.get("/payments", authenticateCompany, permit("finance.view"), async (req, res) => {
    const q = input(z.object({ invoiceId: idInput.optional() }), req.query);
    const db = (await database()) as any;
    sendData(
      res,
      await db.payments
        .find(q.invoiceId ? { invoiceId: q.invoiceId } : {})
        .sort({ businessDate: -1, _id: -1 })
        .lean(),
    );
  });
  const taskInput = z.strictObject({
    title: z.string().trim().min(1).max(200),
    assigneeId: idInput,
    enquiryId: idInput.optional(),
    dueOn: businessDay,
    priority: z.enum(["High", "Normal", "Low"]),
    reason: z.string().max(500).optional(),
  });
  /** Assignees must be active staff; linked enquiries must exist. */
  async function checkTaskRefs(
    db: any,
    p: { assigneeId?: string | undefined; enquiryId?: string | undefined },
  ) {
    if (
      p.assigneeId &&
      !(await db.users.exists({
        _id: p.assigneeId,
        status: "Active",
        role: { $in: [...companyRoles] },
      }))
    )
      throw new HttpError("CONFLICT");
    if (p.enquiryId && !(await db.enquiries.exists({ _id: p.enquiryId, archived: false })))
      throw new HttpError("CONFLICT");
  }
  router.post("/tasks", authenticateCompany, permit("tasks.manage"), async (req, res) => {
    const p = input(taskInput, req.body);
    const db = (await database()) as any;
    await checkTaskRefs(db, p);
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
    await checkTaskRefs(db, p);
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
        { $set: { status: "Done" }, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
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
  // Approved cohort contract: members is a positive head count (no per-member records).
  const cohortFields = {
    name: z.string().trim().min(1).max(200),
    employer: z.string().trim().min(1).max(200),
    propertyId: idInput.optional(),
    quoteId: idInput.optional(),
    checkIn: businessDay,
    checkOut: businessDay,
    members: z.number().int().min(1).max(10000),
    allowancePaise: z.coerce.bigint().nonnegative(),
    funding: z.enum(["Employer", "Allowance", "Employee"]),
  };
  /** Selected property and quote must exist and agree; the quote must be eligible. */
  async function checkCohortRefs(
    db: Database,
    value: { propertyId?: string | undefined; quoteId?: string | undefined },
    tx: ClientSession,
    res: Response,
  ) {
    if (value.propertyId) await guardPropertyDependency(db, tx, res, value.propertyId, "cohorts");
    if (value.quoteId) {
      const quote = await db.quotes
        .findOne({ _id: value.quoteId, ...eligibleQuote() })
        .session(tx)
        .lean();
      if (!quote) throw new HttpError("CONFLICT");
      if (value.propertyId) {
        const unit = await db.units.findById(quote.unitId).session(tx).lean();
        if (!unit || String(unit.propertyId) !== value.propertyId) throw new HttpError("CONFLICT");
      }
    }
  }
  router.post("/cohorts", authenticateCompany, permit("cohorts.manage"), async (req, res) => {
    const p = input(z.strictObject(cohortFields), req.body);
    if (p.checkIn >= p.checkOut) throw new HttpError("INVALID_BODY");
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      await checkCohortRefs(db, p, tx, res);
      const now = new Date();
      const [created] = await db.cohorts.create(
        [
          {
            ...p,
            approval: "Requested",
            archived: false,
            revision: 1,
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session: tx },
      );
      await db.audit_events.create([audited(res, "cohort.create", "cohorts", created._id)], {
        session: tx,
      });
      return created;
    });
    sendData(res, row);
  });
  router.patch("/cohorts/:id", authenticateCompany, permit("cohorts.manage"), async (req, res) => {
    const p = input(
      z
        .strictObject(cohortFields)
        .partial()
        .refine((v) => Object.keys(v).length > 0),
      req.body,
    );
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      // Only requested cohorts are editable; decisions are preserved history.
      const current = await db.cohorts
        .findOne({ _id: req.params.id, approval: "Requested", archived: false })
        .session(tx)
        .lean();
      if (!current) throw new HttpError("CONFLICT");
      const merged = {
        propertyId: p.propertyId ?? (current.propertyId ? String(current.propertyId) : undefined),
        quoteId: p.quoteId ?? (current.quoteId ? String(current.quoteId) : undefined),
      };
      if ((p.checkIn ?? current.checkIn) >= (p.checkOut ?? current.checkOut))
        throw new HttpError("INVALID_BODY");
      await checkCohortRefs(db, merged, tx, res);
      const updated = await db.cohorts
        .findOneAndUpdate(
          { _id: current._id, approval: "Requested", revision: current.revision },
          { $set: p, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
          { returnDocument: "after", session: tx },
        )
        .lean();
      if (!updated) throw new HttpError("CONFLICT");
      await db.audit_events.create(
        [
          {
            ...audited(res, "cohort.update", "cohorts", updated._id),
            change: { fields: Object.keys(p) },
          },
        ],
        { session: tx },
      );
      return updated;
    });
    sendData(res, row);
  });
  router.get("/cohorts", authenticateCompany, permit("cohorts.view"), async (_req, res) => {
    const db = (await database()) as any;
    sendData(res, await db.cohorts.find({ archived: false }).sort({ checkIn: 1 }).lean());
  });
  router.get("/cohorts/:id", authenticateCompany, permit("cohorts.view"), async (req, res) => {
    input(idInput, req.params.id);
    const db = (await database()) as any;
    const row = await db.cohorts.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    sendData(res, row);
  });
  router.post(
    "/cohorts/:id/:decision",
    authenticateCompany,
    permit("cohorts.approve"),
    async (req, res) => {
      const decision = input(z.enum(["approve", "decline"]), req.params.decision);
      const db = (await database()) as any;
      const cohort = await db.cohorts
        .findOne({ _id: req.params.id, approval: "Requested", archived: false })
        .lean();
      if (!cohort) throw new HttpError("CONFLICT");
      if (
        decision === "approve" &&
        (!cohort.quoteId || !(await db.quotes.exists({ _id: cohort.quoteId, ...eligibleQuote() })))
      )
        throw new HttpError("CONFLICT");
      const row = await db.cohorts
        .findOneAndUpdate(
          { _id: cohort._id, approval: "Requested", revision: cohort.revision },
          {
            $set: { approval: decision === "approve" ? "Approved" : "Declined" },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      await db.audit_events.create(audited(res, `cohort.${decision}`, "cohorts", row._id));
      sendData(res, row);
    },
  );
  // Restricted settings values are revealed only to the role that may edit them.
  const restrictedSettings =
    "+routingPhone +finance.paymentInstruction +finance.issuer.gstin +finance.issuer.address";
  router.get("/settings", authenticateCompany, permit("settings.view"), async (_req, res) => {
    const db = (await database()) as any;
    const editor = authenticated(res).user.role === "Super Admin";
    sendData(
      res,
      await db.settings
        .findOne({ key: "operations" })
        .select(editor ? restrictedSettings : "")
        .lean(),
    );
  });
  router.patch(
    "/settings",
    authenticateCompany,
    requireRole(["Super Admin"], (res, auth, fields) => auditDenial(res, auth.user, fields)),
    async (req, res) => {
      const p = input(
        z.strictObject({
          zones: z
            .array(z.string().trim().min(1).max(100))
            .max(50)
            .refine((v) => new Set(v).size === v.length),
          hours: z
            .strictObject({
              open: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
              close: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
            })
            .refine((h) => h.open < h.close),
          routingPhone: z
            .string()
            .regex(/^\+[1-9][0-9]{7,14}$/)
            .optional(),
          finance: z
            .strictObject({
              issuer: invoiceIssuerSchema.optional(),
              paymentInstruction: z.string().trim().max(1000).optional(),
              paymentVerified: z.boolean(),
            })
            .optional(),
        }),
        req.body,
      );
      const db = (await database()) as any;
      // Nested finance values are set field by field so omitted keys are never wiped.
      const { finance, ...top } = p;
      const set: Record<string, unknown> = { ...top };
      if (finance)
        for (const [key, value] of Object.entries(finance))
          if (value !== undefined) set[`finance.${key}`] = value;
      const row = await db.settings
        .findOneAndUpdate(
          { key: "operations" },
          {
            $set: set,
            $setOnInsert: { key: "operations", createdAt: new Date(), revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { upsert: true, returnDocument: "after" },
        )
        .select(restrictedSettings)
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
      db.tasks.countDocuments({ archived: false, status: "Done" }),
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
        from: businessDay.optional(),
        to: businessDay.optional(),
        format: z.enum(["json", "csv"]).default("json"),
      }),
      req.query,
    );
    if (q.from && q.to && q.from >= q.to) throw new HttpError("INVALID_BODY");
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
    const model = Object.hasOwn(source, kind) ? source[kind] : undefined;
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
      // Formula-like cells are neutralised with a leading apostrophe, then always quoted.
      const safe = (value: unknown) => {
        const text =
          value instanceof Date
            ? value.toISOString()
            : typeof value === "object" && value !== null
              ? JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v))
              : String(value ?? "");
        const neutral = /^[\s]*[=+\-@]|^[\t\r]/.test(text) ? `'${text}` : text;
        return `"${neutral.replaceAll('"', '""')}"`;
      };
      const csv = [
        keys.join(","),
        ...flattened.map((row: any) => keys.map((key) => safe(row[key])).join(",")),
      ].join("\r\n");
      res
        .status(200)
        .type("text/csv; charset=utf-8")
        .set(
          "Content-Disposition",
          `attachment; filename="xplore-${kind}-report${q.from ? `-${q.from}` : ""}${q.to ? `-to-${q.to}` : ""}.csv"`,
        )
        .send(csv);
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
  /**
   * Server port of the approved money.totals arithmetic in integer paise: the discount is
   * allocated across lines in proportion (remainder on the last line), tax is computed on the
   * discounted amount with half-up rounding (extracted when inclusive), charges = net + tax,
   * total = charges + deposit and balance = total - token.
   */
  function reconcileOffer(snapshot: z.infer<typeof offerSnapshot>) {
    if (!snapshot.lines.length) throw new HttpError("INVALID_BODY");
    const ratio = (n: bigint, a: bigint, b: bigint) => (n * a + b / 2n) / b;
    const amounts = snapshot.lines.map((l) => BigInt(l.quantity) * l.unitPaise);
    const gross = amounts.reduce((a, b) => a + b, 0n);
    if (snapshot.discountPaise > gross) throw new HttpError("INVALID_BODY");
    let left = snapshot.discountPaise;
    let net = 0n;
    let tax = 0n;
    snapshot.lines.forEach((line, index) => {
      const amount = amounts[index]!;
      const share =
        index === amounts.length - 1
          ? left
          : gross
            ? [left, (snapshot.discountPaise * amount) / gross].reduce((a, b) => (a < b ? a : b))
            : 0n;
      left -= share;
      const discounted = amount - share;
      const bps = BigInt(line.taxBps);
      const lineTax = line.taxInclusive
        ? ratio(discounted, bps, 10000n + bps)
        : ratio(discounted, bps, 10000n);
      net += line.taxInclusive ? discounted - lineTax : discounted;
      tax += lineTax;
    });
    const charges = net + tax;
    const total = charges + snapshot.depositPaise;
    if (snapshot.tokenPaise > total) throw new HttpError("INVALID_BODY");
    if (
      net !== snapshot.netPaise ||
      tax !== snapshot.taxPaise ||
      charges !== snapshot.chargesPaise ||
      total !== snapshot.totalPaise ||
      total - snapshot.tokenPaise !== snapshot.balancePaise
    )
      throw new HttpError("INVALID_BODY");
    return snapshot;
  }
  /** Re-reads a persisted snapshot through the contract (ObjectIds and longs normalized). */
  function storedSnapshot(value: unknown) {
    return input(
      offerSnapshot,
      JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v))),
    );
  }
  const appliedKey = (r: {
    rateRuleId: string;
    from: string;
    to: string;
    kind: string;
    amountPaise: bigint;
    packageNights?: number | undefined;
    source: string;
  }) =>
    [
      r.rateRuleId,
      r.from,
      r.to,
      r.kind,
      r.amountPaise.toString(),
      r.packageNights ?? "",
      r.source,
    ].join("|");
  /**
   * The snapshot must carry exactly the approved rate combination the server prices for the
   * stay (coverage, precedence, validity, package eligibility and amounts), the rent line must
   * equal the priced rent, and discounts stay within the approved limit. Custom pricing needs
   * an explicit reason and an approver holding quotes.approve (Super Admin); a client flag alone grants nothing.
   */
  async function validateAppliedRates(
    db: any,
    snapshot: z.infer<typeof offerSnapshot>,
    quote: { unitId: unknown; checkIn: string; checkOut: string; quantity: number },
    actor: ReturnType<typeof principal>,
    tx?: ClientSession,
  ) {
    const priced = await priceStay(
      db,
      quote.unitId,
      quote.checkIn,
      quote.checkOut,
      quote.quantity,
      snapshot.basis === "Package" ? "Package" : "Nightly",
      tx,
    );
    if (!priced) throw new HttpError("INVALID_BODY");
    const expected = priced.appliedRates.map(appliedKey).sort();
    const supplied = snapshot.appliedRates.map(appliedKey).sort();
    if (expected.length !== supplied.length || expected.some((k, i) => k !== supplied[i]))
      throw new HttpError("INVALID_BODY");
    if (snapshot.customApproved && !hasPermission(actor, "quotes.approve"))
      throw new HttpError("FORBIDDEN");
    const rent = snapshot.lines[0];
    if (!rent) throw new HttpError("INVALID_BODY");
    if (snapshot.basis === "Custom") {
      if (!snapshot.customApproved || !snapshot.customReason?.trim())
        throw new HttpError("INVALID_BODY");
    } else if (BigInt(rent.quantity) * rent.unitPaise !== priced.rentPaise)
      throw new HttpError("INVALID_BODY");
    if (snapshot.discountPaise > priced.maxDiscountPaise) throw new HttpError("INVALID_BODY");
  }
  router.patch("/quotes/:id", authenticateCompany, permit("quotes.create"), async (req, res) => {
    const payload = input(
      z.strictObject({ snapshot: offerSnapshot, expiresAt: z.coerce.date().optional() }),
      req.body,
    );
    if (payload.expiresAt && payload.expiresAt.getTime() <= Date.now())
      throw new HttpError("INVALID_BODY");
    reconcileOffer(payload.snapshot);
    const actor = principal(authenticated(res));
    const db = (await database()) as any;
    const row = await db.connection.transaction(async (tx: ClientSession) => {
      // Only drafts are editable; approved and shared snapshots are immutable.
      const current = await db.quotes
        .findOne({ _id: req.params.id, status: "Draft", archived: false })
        .session(tx)
        .lean();
      if (!current) throw new HttpError("CONFLICT");
      await validateAppliedRates(db, payload.snapshot, current, actor, tx);
      const updated = await db.quotes
        .findOneAndUpdate(
          { _id: current._id, status: "Draft", revision: current.revision },
          { $set: payload, $inc: { revision: 1 }, $currentDate: { updatedAt: true } },
          { returnDocument: "after", session: tx },
        )
        .lean();
      if (!updated) throw new HttpError("CONFLICT");
      await db.audit_events.create([audited(res, "quote.update", "quotes", current._id)], {
        session: tx,
      });
      return updated;
    });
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
      if (payload.expiresAt.getTime() <= Date.now()) throw new HttpError("INVALID_BODY");
      reconcileOffer(payload.snapshot);
      const actor = principal(authenticated(res));
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: any) => {
        const previous = await db.quotes
          .findOne({ _id: req.params.id, archived: false, status: { $in: ["Approved", "Shared"] } })
          .session(tx)
          .lean();
        if (!previous) throw new HttpError("CONFLICT");
        // A reserved offer cannot be superseded; amendments go through extension quotes.
        if (
          await db.bookings
            .exists({ quoteId: previous._id, status: { $ne: "Cancelled" } })
            .session(tx)
        )
          throw new HttpError("CONFLICT");
        await validateAppliedRates(db, payload.snapshot, previous, actor, tx);
        const [created] = await db.quotes.insertMany(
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
              createdAt: new Date(),
              updatedAt: new Date(),
            },
          ],
          { session: tx },
        );
        const superseded = await db.quotes.updateOne(
          { _id: previous._id, status: previous.status, revision: previous.revision },
          {
            $set: { status: "Superseded" },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { session: tx },
        );
        if (!superseded.modifiedCount) throw new HttpError("CONFLICT");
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
    permit("quotes.share"),
    async (req, res) => {
      const db = (await database()) as any;
      const row = await db.quotes
        .findOneAndUpdate(
          {
            _id: req.params.id,
            status: "Approved",
            archived: false,
            expiresAt: { $gt: new Date() },
          },
          {
            $set: { status: "Shared", sharedAt: new Date() },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { returnDocument: "after" },
        )
        .lean();
      if (!row) throw new HttpError("CONFLICT");
      await db.audit_events.create(audited(res, "quote.share", "quotes", row._id));
      sendData(res, row);
    },
  );
  router.get("/bookings/:id", authenticateCompany, permit("bookings.view"), async (req, res) => {
    const db = (await database()) as any;
    const row = await db.bookings.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    sendData(res, row);
  });
  const bookingReason = z.strictObject({ reason: z.string().trim().min(1).max(500) });
  async function changeBookingStatus(req: Request, res: Response, nextStatus: string) {
    const reason = nextStatus === "Cancelled" ? input(bookingReason, req.body).reason : undefined;
    const db = (await database()) as any;
    const row = await db.bookings.findOne({ _id: req.params.id, archived: false }).lean();
    if (!row) throw new HttpError("NOT_FOUND");
    const allowed: Record<string, string[]> = {
      Confirmed: ["Checked-in", "Cancelled"],
      "Checked-in": ["Checked-out", "Cancelled"],
    };
    if (!allowed[row.status]?.includes(nextStatus)) throw new HttpError("CONFLICT");
    const updated = await db.connection.transaction(async (tx: ClientSession) => {
      // The guarded status write comes first, so a concurrent duplicate cancellation fails
      // before it can release inventory a second time.
      const changed = await db.bookings
        .findOneAndUpdate(
          { _id: row._id, status: row.status, revision: row.revision },
          {
            $set: { status: nextStatus, ...(reason && { reason }) },
            $inc: { revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { returnDocument: "after", session: tx },
        )
        .lean();
      if (!changed) throw new HttpError("CONFLICT");
      if (nextStatus === "Cancelled") {
        const days = stayDays(row.checkIn, row.checkOut);
        const released = await db.availability.updateMany(
          { unitId: row.unitId, day: { $in: days }, reservedCount: { $gte: row.quantity } },
          {
            $inc: { reservedCount: -row.quantity, revision: 1 },
            $currentDate: { updatedAt: true },
          },
          { session: tx },
        );
        if (released.modifiedCount !== days.length) throw new HttpError("CONFLICT");
      }
      await db.audit_events.create(
        [audited(res, `booking.${nextStatus.toLowerCase()}`, "bookings", row._id)],
        { session: tx },
      );
      return changed;
    });
    sendData(res, updated);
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
      const p = input(
        z.strictObject({ quoteId: idInput, reason: z.string().trim().min(1).max(500) }),
        req.body,
      );
      const db = (await database()) as any;
      const row = await db.connection.transaction(async (tx: ClientSession) => {
        const booking = await db.bookings
          .findOne({ _id: req.params.id, status: "Checked-in", archived: false })
          .session(tx)
          .lean();
        const quote = await db.quotes
          .findOne({ _id: p.quoteId, ...eligibleQuote() })
          .session(tx)
          .lean();
        // The extension offer must be a distinct quote for the same enquiry, unit and quantity,
        // starting exactly at the current checkout and not already backing a reservation.
        if (
          !booking ||
          !quote ||
          String(quote._id) === String(booking.quoteId) ||
          String(quote.enquiryId) !== String(booking.enquiryId) ||
          String(quote.unitId) !== String(booking.unitId) ||
          quote.quantity !== booking.quantity ||
          quote.checkIn !== booking.checkOut ||
          quote.checkOut <= quote.checkIn ||
          (await db.bookings
            .exists({ quoteId: quote._id, status: { $ne: "Cancelled" } })
            .session(tx))
        )
          throw new HttpError("CONFLICT");
        // Only the additional nights are reserved.
        await reserveDates(
          db,
          tx,
          quote.unitId,
          quote.checkIn,
          quote.checkOut,
          quote.quantity,
          booking._id,
        );
        const extended = await db.bookings
          .findOneAndUpdate(
            {
              _id: booking._id,
              status: "Checked-in",
              checkOut: booking.checkOut,
              revision: booking.revision,
            },
            {
              $set: { checkOut: quote.checkOut, reason: p.reason },
              $inc: { revision: 1 },
              $currentDate: { updatedAt: true },
            },
            { returnDocument: "after", session: tx },
          )
          .lean();
        if (!extended) throw new HttpError("CONFLICT");
        await db.audit_events.create(
          [
            {
              ...audited(res, "booking.extend", "bookings", booking._id),
              change: { fields: ["checkOut", "reason"] },
            },
          ],
          { session: tx },
        );
        return extended;
      });
      sendData(res, row);
    },
  );
  return router;
}
