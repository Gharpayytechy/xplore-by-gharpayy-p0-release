// Readable lookups for staff selectors (properties, units, enquiries, staff and owners by name
// instead of IDs). Lists are server-searched and paginated; labels for records outside the first
// page are resolved by ID so nothing past the first 25 becomes unreachable or unnamed.
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/features/auth/api";
import { type Row, text } from "./commercial";

/** Search input that reports its value after the user pauses typing. */
export function useDebounced<T>(value: T, ms = 300) {
  const [current, setCurrent] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setCurrent(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return current;
}

/** One option of a server-searched selector. */
export interface LookupOption {
  value: string;
  label: string;
  hint?: string | undefined;
}
export interface LookupPage {
  options: LookupOption[];
  hasMore: boolean;
}
export type Loader = (search: string, page: number) => Promise<LookupPage>;

const query = (values: Record<string, string | number | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined && value !== "") params.set(key, String(value));
  return params.toString();
};

// ---------------------------------------------------------------- Properties
const propertyCache = new Map<string, Row>();
const pendingIds = new Set<string>();
const listeners = new Set<() => void>();
let snapshot: Row[] = [];
let primed = false;

function remember(rows: Row[]) {
  rows.forEach((row) => propertyCache.set(row._id, row));
  snapshot = [...propertyCache.values()].sort((a, b) =>
    text(a["name"]).localeCompare(text(b["name"])),
  );
  listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Staff property listing (every workflow state). */
export async function fetchProperties(params: {
  search?: string | undefined;
  page?: number | undefined;
  state?: string | undefined;
  ids?: string[] | undefined;
}) {
  const result = await api<{ properties: Row[]; hasMore: boolean }>(
    `/staff/properties?${query({
      search: params.search?.trim(),
      page: params.page,
      state: params.state,
      ids: params.ids?.join(","),
    })}`,
  );
  remember(result.properties);
  return result;
}

const propertyText = (p: Row) => text(p["name"]) || text(p["publicId"]);
export const propertyOption = (p: Row): LookupOption => ({
  value: p._id,
  label: propertyText(p),
  hint: [text(p["locality"]), text(p["state"]) !== "Published" ? text(p["state"]) : ""]
    .filter(Boolean)
    .join(" · "),
});

/** Searchable, paginated property loader; pass a state to restrict (quotes need Published). */
export const propertyLoader =
  (state?: string): Loader =>
  async (search, page) => {
    const result = await fetchProperties({ search, page, state });
    return { options: result.properties.map(propertyOption), hasMore: result.hasMore };
  };

/**
 * Properties known to the page: the first page plus any IDs the page references, so labels in
 * tables resolve for every record, not just the first 25. Shared across components.
 */
export function useProperties(ids: unknown[] = []) {
  const rows = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => snapshot,
  );
  const wanted = ids
    .map((id) => text(id))
    .filter((id) => /^[a-f0-9]{24}$/i.test(id) && !propertyCache.has(id) && !pendingIds.has(id));
  const key = [...new Set(wanted)].sort().join(",");
  useEffect(() => {
    if (primed) return;
    primed = true;
    void fetchProperties({}).catch(() => {
      primed = false;
    });
  }, []);
  useEffect(() => {
    if (!key) return;
    const missing = key.split(",");
    missing.forEach((id) => pendingIds.add(id));
    for (let i = 0; i < missing.length; i += 25) {
      const chunk = missing.slice(i, i + 25);
      void fetchProperties({ ids: chunk })
        .catch(() => undefined)
        .finally(() => chunk.forEach((id) => pendingIds.delete(id)));
    }
  }, [key]);
  return rows;
}

export function useUnits(enabled = true) {
  const [units, setUnits] = useState<Row[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void api<{ units: Row[] }>("/units")
      .then((r) => current && setUnits(r.units))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [enabled]);
  return units;
}

export const propertyLabel = (properties: Row[], id: unknown) => {
  const p = properties.find((x) => x._id === text(id));
  return p ? propertyText(p) : "";
};

export const unitLabel = (units: Row[], properties: Row[], id: unknown) => {
  const u = units.find((x) => x._id === text(id));
  if (!u) return "";
  const property = propertyLabel(properties, u["propertyId"]);
  return `${property ? `${property} · ` : ""}${text(u["name"])} (${text(u["code"])})`;
};

// ---------------------------------------------------------------- Enquiries
/** Staff never receive the sensitive alias, so enquiries are named by kind, stage and date. */
export const enquiryLabel = (e: Row) =>
  [text(e["kind"]) || "Enquiry", text(e["stage"])].filter(Boolean).join(" · ");
export const enquiryOption = (e: Row): LookupOption => ({
  value: e._id,
  label: enquiryLabel(e),
  hint: [text(e["channel"]), text(e["createdAt"]).slice(0, 10), `#${e._id.slice(-6)}`]
    .filter(Boolean)
    .join(" · "),
});
export const enquiryLoader: Loader = async (search, page) => {
  const result = await api<{ enquiries: Row[]; hasMore: boolean }>(
    `/staff/enquiries?${query({ search: search.trim(), page })}`,
  );
  return { options: result.enquiries.map(enquiryOption), hasMore: result.hasMore };
};
/** Resolves one enquiry outside the loaded page (the server applies role scope). */
export const fetchEnquiry = (id: string) => api<Row>(`/staff/enquiries/${id}`);

// ---------------------------------------------------------------- Staff and owners
export interface Person {
  id: string;
  displayName: string;
  email?: string | undefined;
  mobile?: string | undefined;
  role?: string | undefined;
  status?: string | undefined;
}
/** Directory of company people who can hold work (Super Admin and Staff), names only. */
async function fetchPeople(params: { search?: string; page?: number; ids?: string[] }) {
  return api<{
    people: Array<{ id: string; displayName: string; active: boolean }>;
    hasMore: boolean;
  }>(
    `/staff/directory?${query({
      search: params.search?.trim(),
      page: params.page,
      ids: params.ids?.join(","),
    })}`,
  );
}
/** Active Super Admin and Staff accounts, searched and paged on the server. */
export const staffLoader: Loader = async (search, page) => {
  const result = await fetchPeople({ search, page });
  return {
    options: result.people.map((u) => ({ value: u.id, label: u.displayName })),
    hasMore: result.hasMore,
  };
};
export async function fetchOwners(params: {
  search?: string | undefined;
  page?: number | undefined;
  ids?: string[] | undefined;
}) {
  return api<{ owners: Person[]; hasMore: boolean }>(
    `/ownerships/owner-candidates?${query({
      search: params.search?.trim(),
      page: params.page,
      ids: params.ids?.join(","),
    })}`,
  );
}
export const ownerLoader: Loader = async (search, page) => {
  const result = await fetchOwners({ search, page });
  return {
    options: result.owners.map((o) => ({
      value: o.id,
      label: o.displayName,
      hint: [o.email, o.mobile, o.status !== "Active" ? o.status : ""].filter(Boolean).join(" · "),
    })),
    hasMore: result.hasMore,
  };
};

/**
 * Names for the assignee IDs on screen, fetched by ID in batches of 25 from the directory, so
 * there is no cap on how many accounts exist. Inactive people keep their names.
 */
export function useStaffNames(ids: unknown[], enabled = true) {
  const [names, setNames] = useState<Record<string, string>>({});
  const key = [...new Set(ids.map((id) => text(id)).filter((id) => /^[a-f0-9]{24}$/i.test(id)))]
    .sort()
    .join(",");
  useEffect(() => {
    if (!key || !enabled) return;
    let current = true;
    const missing = key.split(",").filter((id) => !(id in names));
    const batches: string[][] = [];
    for (let i = 0; i < missing.length; i += 25) batches.push(missing.slice(i, i + 25));
    void Promise.all(batches.map((ids) => fetchPeople({ ids })))
      .then((results) => {
        if (!current) return;
        const found: Record<string, string> = {};
        for (const r of results) for (const p of r.people) found[p.id] = p.displayName;
        if (Object.keys(found).length) setNames((prev) => ({ ...prev, ...found }));
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return names;
}

/** Labels for enquiries referenced by ID (role scope applies; unreadable ones stay unnamed). */
export function useEnquiryLabels(ids: unknown[], enabled = true) {
  const [labels, setLabels] = useState<Record<string, string>>({});
  const key = [...new Set(ids.map((id) => text(id)).filter((id) => /^[a-f0-9]{24}$/i.test(id)))]
    .sort()
    .join(",");
  useEffect(() => {
    if (!key || !enabled) return;
    let current = true;
    const missing = key.split(",").filter((id) => !(id in labels));
    void Promise.all(
      missing.map((id) =>
        fetchEnquiry(id)
          .then((e) => [id, enquiryLabel(e)] as const)
          .catch(() => [id, ""] as const),
      ),
    ).then(
      (pairs) =>
        current && setLabels((previous) => ({ ...previous, ...Object.fromEntries(pairs) })),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return labels;
}
