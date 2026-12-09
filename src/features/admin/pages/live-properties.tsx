import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";
import { usePermissions } from "@/features/admin/live/commercial";
import { useDebounced } from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  EmptyState,
  Feedback,
  Field,
  FormDialog,
  FormGrid,
  LivePage,
  Loading,
  Pager,
  SearchBox,
  Table,
  Toolbar,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";

type Property = {
  _id: string;
  publicId: string;
  name: string;
  locality: string;
  zone?: string;
  landmark?: string;
  roomOptions: string[];
  publishedFacts: string[];
  state: "Draft" | "Review" | "Published";
  archived?: boolean;
  photos?: Array<Record<string, string>>;
  provenance?: Array<Record<string, string>>;
};
type PropertyPayload = Omit<Property, "_id" | "archived">;
type StateFilter = "" | Property["state"];

const blank: PropertyPayload = {
  publicId: "",
  name: "",
  locality: "",
  zone: "",
  landmark: "",
  roomOptions: [],
  publishedFacts: [],
  state: "Draft",
  photos: [],
  provenance: [],
};
const states = ["Draft", "Review", "Published"] as const;
const textFields = [
  ["name", "Property name", true],
  ["publicId", "Public ID", true],
  ["locality", "Locality", true],
  ["zone", "Zone", false],
  ["landmark", "Landmark", false],
] as const;

export function LivePropertiesPage() {
  const can = usePermissions();
  const [rows, setRows] = useState<Property[]>([]);
  const [draft, setDraft] = useState<PropertyPayload | null>(null);
  const [editingId, setEditingId] = useState<string>();
  const [query, setQuery] = useState("");
  const [state, setState] = useState<StateFilter>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [roomText, setRoomText] = useState("");
  const search = useDebounced(query);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  // A new search or state filter starts again from the first page.
  useEffect(() => setPage(1), [search, state]);

  const load = useCallback(async () => {
    try {
      // Staff listing: every workflow state, searched and paged on the server.
      const params = new URLSearchParams({ page: String(page) });
      if (state) params.set("state", state);
      if (search.trim()) params.set("search", search.trim());
      const result = await api<{ properties: Property[]; hasMore: boolean }>(
        `/staff/properties?${params.toString()}`,
      );
      setRows(result.properties);
      setHasMore(result.hasMore);
      setError("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load live properties.");
    } finally {
      setLoading(false);
    }
  }, [search, state, page]);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const roomOptions = roomText
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean);
      await api<Property>(
        editingId ? `/properties/${editingId}` : "/properties",
        editingId ? "PATCH" : "POST",
        { ...draft, roomOptions },
      );
      setDraft(null);
      setEditingId(undefined);
      setNotice(editingId ? "Property updated." : "Property created as a draft.");
      await load();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : "Unable to save property.");
    } finally {
      setBusy(false);
    }
  };
  const transition = async (id: string, action: "review" | "publish" | "archive") => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await api(`/properties/${id}/${action}`, "POST", {});
      setNotice(
        action === "review"
          ? "Sent for review."
          : action === "publish"
            ? "Property published."
            : "Property archived.",
      );
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to update property.");
    } finally {
      setBusy(false);
    }
  };
  const create = () => {
    setEditingId(undefined);
    setFormError("");
    setRoomText("");
    setDraft({ ...blank });
  };

  return (
    <LivePage
      title="Properties"
      description="Database-backed property catalogue. Draft and review records stay internal until published."
      actions={
        can("properties.create") && (
          <Button onClick={create}>
            <Plus /> Create property
          </Button>
        )
      }
    >
      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Search by name or public ID" />
        <label>
          State
          <Choice value={state} onChange={(e) => setState(e.target.value as StateFilter)}>
            <option value="">All states</option>
            {states.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Choice>
        </label>
      </Toolbar>
      <Feedback error={error} notice={notice} onDismiss={() => (setError(""), setNotice(""))} />
      {loading ? (
        <Loading label="Loading properties…" />
      ) : !rows.length ? (
        <EmptyState
          title={query || state ? "No matching properties" : "No properties yet"}
          description={
            query || state
              ? "Try a different search or state."
              : "Create the first property to start the catalogue."
          }
          action={
            !query &&
            !state &&
            can("properties.create") && (
              <Button variant="outline" onClick={create}>
                <Plus /> Create property
              </Button>
            )
          }
        />
      ) : (
        <Table headers={["Property", "Locality", "Room options", "State", ""]}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td>
                <Cell primary={row.name} secondary={row.publicId} />
              </td>
              <td>
                <Cell
                  primary={row.locality}
                  secondary={[row.zone, row.landmark].filter(Boolean).join(" · ")}
                />
              </td>
              <td>{row.roomOptions.length ? row.roomOptions.join(", ") : "—"}</td>
              <td>
                <Badge>{row.state}</Badge>
              </td>
              <Actions>
                {can("properties.edit") && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingId(row._id);
                      setFormError("");
                      setRoomText(row.roomOptions.join(", "));
                      setDraft({
                        publicId: row.publicId,
                        name: row.name,
                        locality: row.locality,
                        zone: row.zone ?? "",
                        landmark: row.landmark ?? "",
                        roomOptions: row.roomOptions,
                        publishedFacts: row.publishedFacts,
                        state: row.state,
                        photos: row.photos ?? [],
                        provenance: row.provenance ?? [],
                      });
                    }}
                  >
                    Edit
                  </Button>
                )}
                {row.state === "Draft" && can("properties.review") && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void transition(row._id, "review")}
                  >
                    Send to review
                  </Button>
                )}
                {row.state === "Review" && can("properties.publish") && (
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => void transition(row._id, "publish")}
                  >
                    Publish
                  </Button>
                )}
                {!row.archived && can("properties.archive") && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => void transition(row._id, "archive")}
                  >
                    Archive
                  </Button>
                )}
              </Actions>
            </tr>
          ))}
        </Table>
      )}
      {!loading && <Pager page={page} hasMore={hasMore} onPage={setPage} />}

      <FormDialog
        open={draft !== null}
        title={editingId ? "Edit property" : "Create property"}
        description="New properties start as drafts and are not visible to customers."
        error={formError}
        busy={busy}
        submitLabel={editingId ? "Save changes" : "Create property"}
        onClose={() => setDraft(null)}
        onSubmit={() => void save()}
      >
        {draft && (
          <FormGrid>
            {textFields.map(([key, label, required]) => (
              <Field key={key} label={required ? label : `${label} (optional)`}>
                <Input
                  value={draft[key] ?? ""}
                  required={required}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                />
              </Field>
            ))}
            <Field label="Room options" hint="Separate options with commas." wide>
              <Input value={roomText} onChange={(e) => setRoomText(e.target.value)} />
            </Field>
          </FormGrid>
        )}
      </FormDialog>
    </LivePage>
  );
}
