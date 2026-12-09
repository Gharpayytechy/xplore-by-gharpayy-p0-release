import { createContext, type FormEvent } from "react";

export function fields(event: FormEvent<HTMLFormElement>) {
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
}

export type Portal = "external" | "company";
/** Accounts the Super Admin creates and manages. */
export type ManagedRole = "Property Owner" | "Staff";
export const managedRoles: ManagedRole[] = ["Staff", "Property Owner"];

export interface User {
  id: string;
  displayName: string;
  /** Absent only for the Super Admin. */
  mobile?: string;
  email: string;
  emailVerified: boolean;
  role: "Customer" | "Super Admin" | ManagedRole;
  status: "Active" | "Inactive" | "Pending";
}

/** Roles offered by Company Sign In. The choice is only a claim the server checks. */
export const companySignInRoles: User["role"][] = ["Super Admin", "Staff", "Property Owner"];
/** Property Owners keep their External-portal sessions; only the sign-in page moved. */
export const portalForRole = (role: User["role"]): Portal =>
  role === "Customer" || role === "Property Owner" ? "external" : "company";
/** Each role's workspace after sign-in. */
export const workspaceFor = (role: User["role"]) =>
  role === "Property Owner" ? "/owner" : role === "Customer" ? "/account" : "/admin";

export const PermissionsContext = createContext<readonly string[]>([]);

export interface Session {
  user: User;
  mustChangePassword: boolean;
  permissions: string[];
}
export interface PropertyPhoto {
  origin?: "sourced" | "uploaded";
  assetKey: string;
  alt: string;
  sourceUrl?: string;
  matchedHeading?: string;
  verifiedOn?: string;
}
export interface PublicProperty {
  publicId: string;
  name: string;
  locality: string;
  zone?: string;
  landmark?: string;
  roomOptions: string[];
  publishedFacts: string[];
  photos: PropertyPhoto[];
  monthlyTier?: string;
  publishedStayMonths?: { min: number; max: number };
  monthlyBand?: { minPaise: string; maxPaise: string };
  amenityNotes?: string;
  houseRules?: string;
  policy?: string;
  depositTerms?: string;
  cancellationTerms?: string;
  sourceUrl?: string;
  retrievedOn?: string;
}
export interface CatalogueResponse {
  properties: PublicProperty[];
}
export const catalogue = () => api<CatalogueResponse>("/catalogue");
export const catalogueProperty = (publicId: string) =>
  api<PublicProperty>(`/catalogue/${encodeURIComponent(publicId)}`);
export interface EnquiryRequest {
  kind: "Stay" | "VirtualTour" | "InPersonTour" | "Corporate" | "Relocation" | "Owner";
  alias: string;
  channel: "Web";
  consent: { state: "Recorded"; recordedAt: string; noticeVersion: string };
  contact?: { name?: string; phoneE164?: string };
  preferences?: Record<string, unknown>;
  intakeKeyDigest?: string;
  intakePayloadDigest?: string;
}
export interface EnquiryRecord extends EnquiryRequest {
  _id: string;
  stage: string;
  createdAt: string;
}
export const submitEnquiry = (payload: EnquiryRequest) =>
  api<EnquiryRecord>("/enquiries", "POST", payload);
export const ownEnquiries = () =>
  api<{ enquiries: EnquiryRecord[]; hasMore: boolean }>("/enquiries");
export function safeReturnUrl(value: string | null | undefined): string {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/account";
}
export function saveEnquiryDraft(draft: EnquiryRequest, returnTo: string) {
  sessionStorage.setItem(
    "xplore-enquiry-draft-v1",
    JSON.stringify({ draft, returnTo: safeReturnUrl(returnTo) }),
  );
}

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Base URL of the versioned API, shared by JSON calls and authenticated downloads. */
export function apiBase() {
  const origin =
    import.meta.env["VITE_XPLORE_API_ORIGIN"] ??
    (["localhost", "127.0.0.1"].includes(window.location.hostname)
      ? `${window.location.protocol}//${window.location.hostname}:4000`
      : "");
  return `${origin}/api/v1`;
}

export async function api<T>(path: string, method = "GET", data?: object): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    method,
    credentials: "include",
    headers:
      method === "GET"
        ? {}
        : { "X-Xplore-CSRF": "1", ...(data && { "Content-Type": "application/json" }) },
    ...(data && { body: JSON.stringify(data) }),
  });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, result.error?.message ?? "Request failed.");
  return result.data as T;
}
