import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/features/auth/api";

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

export function LivePropertiesPage() {
  const [rows, setRows] = useState<Property[]>([]);
  const [draft, setDraft] = useState<PropertyPayload | null>(null);
  const [editingId, setEditingId] = useState<string>();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("Loading properties…");
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const result = await api<{ properties: Property[] }>(
        `/properties${query ? `?search=${encodeURIComponent(query)}` : ""}`,
      );
      setRows(result.properties);
      setStatus("");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to load live properties.");
      setStatus("");
    }
  }, [query]);
  useEffect(() => {
    void load();
  }, [load]);
  const save = async () => {
    if (!draft) return;
    setError("");
    setStatus("Saving…");
    try {
      await api<Property>(
        editingId ? `/properties/${editingId}` : "/properties",
        editingId ? "PATCH" : "POST",
        draft,
      );
      setDraft(null);
      setEditingId(undefined);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to save property.");
      setStatus("");
    }
  };
  const transition = async (id: string, action: "review" | "publish" | "archive") => {
    setError("");
    try {
      await api(`/properties/${id}/${action}`, "POST", {});
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Unable to update property.");
    }
  };
  return (
    <main className="page-width account-page">
      <p className="eyebrow">LIVE OPERATIONS</p>
      <h1>Properties</h1>
      <p>Database-backed property catalogue. Changes require authenticated permissions.</p>
      <div className="hero-actions">
        <Input
          placeholder="Search properties"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          onClick={() => {
            setEditingId(undefined);
            setDraft({ ...blank });
          }}
        >
          Create property
        </Button>
      </div>
      {error && (
        <p role="alert" className="validation-error">
          {error}
        </p>
      )}
      {status && <p>{status}</p>}
      {draft && (
        <section className="framed-tool profile-form">
          <h2>{editingId ? "Edit property" : "Create property"}</h2>
          {(["publicId", "name", "locality", "zone", "landmark"] as const).map((field) => (
            <label className="field-label" key={field}>
              {field}
              <Input
                value={draft[field] ?? ""}
                onChange={(e) => setDraft({ ...draft, [field]: e.target.value })}
                required={field !== "zone" && field !== "landmark"}
              />
            </label>
          ))}
          <label className="field-label">
            Room options (comma separated)
            <Input
              value={draft.roomOptions.join(", ")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  roomOptions: e.target.value
                    .split(",")
                    .map((v) => v.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <div className="hero-actions">
            <Button onClick={() => void save()}>Save</Button>
            <Button variant="outline" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </section>
      )}
      {!rows.length && !status ? (
        <p>No live properties found.</p>
      ) : (
        <div className="framed-tool">
          {rows.map((row) => (
            <article key={row._id} className="ops-row-actions">
              <div>
                <strong>{row.name}</strong>
                <small>
                  {row.locality}
                  {row.zone ? ` · ${row.zone}` : ""} · {row.state}
                </small>
              </div>
              <Button
                variant="outline"
                onClick={() => {
                  setEditingId(row._id);
                  setDraft({ ...row });
                }}
              >
                Edit
              </Button>
              {row.state === "Draft" && (
                <Button variant="outline" onClick={() => void transition(row._id, "review")}>
                  Review
                </Button>
              )}
              {row.state === "Review" && (
                <Button variant="outline" onClick={() => void transition(row._id, "publish")}>
                  Publish
                </Button>
              )}
              {!row.archived && (
                <Button variant="outline" onClick={() => void transition(row._id, "archive")}>
                  Archive
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
