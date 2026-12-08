import type { Request, RequestHandler, Response } from "express";
import { HttpError } from "../http/responses.ts";
import type { Portal, Role, Session, User } from "./models.ts";
import { hasPermission, canUsePortal, type Permission, type Principal } from "./policy.ts";

export interface Authentication {
  user: User;
  session: Session;
}

declare module "express-serve-static-core" {
  interface Locals {
    authentication?: Authentication;
  }
}

export function principal({ user, session }: Authentication): Principal {
  return {
    userId: user._id.toString(),
    role: user.role,
    portal: session.portal,
    purpose: session.purpose,
  };
}

export function authenticated(res: Response): Authentication {
  if (!res.locals.authentication) throw new HttpError("AUTH_REQUIRED");
  return res.locals.authentication;
}

export function requireAuthentication(
  portal: Portal | ((req: Request) => Portal),
  resolve: (req: Request, portal: Portal) => Promise<Authentication>,
): RequestHandler {
  return async (req, res, next) => {
    const expected = typeof portal === "function" ? portal(req) : portal;
    const auth = await resolve(req, expected);
    if (auth.session.portal !== expected || !canUsePortal(auth.user.role, expected)) {
      throw new HttpError("AUTH_REQUIRED");
    }
    res.locals.authentication = auth;
    next();
  };
}

type AuditDenial = (
  res: Response,
  authentication: Authentication,
  fields: string[],
) => Promise<void>;

function requireAccess(
  allowed: (principal: Principal, req: Request) => boolean,
  auditDenial: AuditDenial,
  fields: string[],
): RequestHandler {
  return async (req, res, next) => {
    const auth = authenticated(res);
    if (!allowed(principal(auth), req)) {
      await auditDenial(res, auth, fields);
      throw new HttpError("FORBIDDEN");
    }
    next();
  };
}

export function requireRole(roles: readonly Role[], auditDenial: AuditDenial): RequestHandler {
  return requireAccess(
    (actor) => actor.purpose === "Full" && roles.includes(actor.role),
    auditDenial,
    [],
  );
}

export function requirePermission(
  permission: Permission,
  auditDenial: AuditDenial,
): RequestHandler {
  return requireAccess((actor) => hasPermission(actor, permission), auditDenial, [permission]);
}
