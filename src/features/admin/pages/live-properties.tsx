import { useQueryClient } from "@tanstack/react-query";
import { propertyCatalogueKey } from "@/features/explore/data/live-catalogue";
import { localities } from "@/features/explore/domain/inventory";
import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/features/auth/api";
import { usePermissions } from "@/features/admin/live/commercial";
import { useDebounced } from "@/features/admin/live/lookups";
import {
  Actions,
  Badge,
  Cell,
  EmptyState,
  Feedback,
  FormDialog,
  LivePage,
  Loading,
  Pager,
  SearchBox,
  Table,
  Toolbar,
} from "@/features/admin/live/ui";
import { Choice } from "@/features/admin/live/choice";
import { PropertyEditor, PropertyThumbnail } from "./property-editor";
import {
  propertyDraft,
  propertyNotes,
  propertyPayload,
  staffPhotoUrl,
  uploadPhoto,
  type Property,
  type PropertyDraft,
} from "./property-form";

const states = ["Draft", "Review", "Published"] as const;
type Action = "review" | "publish" | "return-to-draft" | "archive";
const labels: Record<Action, string> = {
  review: "Send to review",
  publish: "Publish property",
  "return-to-draft": "Return to draft",
  archive: "Archive property",
};
const confirmation: Record<Action, string> = {
  review: "The draft will be locked for editing while awaiting review.",
  publish:
    "Confirm the property information, sources, and every gallery image. Approved content becomes visible to customers.",
  "return-to-draft":
    "A published property and its photos will temporarily become unavailable to customers until published again.",
  archive:
    "This property will be removed from public and active staff listings. Historical records are retained.",
};

export function LivePropertiesPage() {
  const can = usePermissions();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<Property[]>([]);
  const [zones, setZones] = useState<string[]>([]);
  const [draft, setDraft] = useState<PropertyDraft | null>(null);
  const [editing, setEditing] = useState<Property>();
  const [preview, setPreview] = useState<Property>();
  const [pending, setPending] = useState<{ property: Property; action: Action }>();
  const [approved, setApproved] = useState(false);
  const [query, setQuery] = useState("");
  const [state, setState] = useState("");
  const [locality, setLocality] = useState("");
  const [localityOptions, setLocalityOptions] = useState<string[]>([...localities]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const search = useDebounced(query);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page: String(page) });
        if (state) params.set("state", state);
        if (locality) params.set("locality", locality);
        if (search.trim()) params.set("search", search.trim());
        const result = await api<{ properties: Property[]; hasMore: boolean }>(
          `/staff/properties?${params}`,
        );
        if (signal.aborted) return;
        setRows(result.properties);
        setLocalityOptions((current) =>
          [...new Set([...current, ...result.properties.map((row) => row.locality)])].sort(),
        );
        setHasMore(result.hasMore);
        setError("");
      } catch (e) {
        if (!signal.aborted)
          setError(e instanceof ApiError ? e.message : "Unable to load properties.");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [search, state, locality, page],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, refresh]);
  useEffect(() => {
    let active = true;
    void api<{ zones: string[]; localities: string[] }>("/staff/properties/options")
      .then((options) => {
        if (!active) return;
        setZones(options.zones);
        setLocalityOptions([...new Set([...localities, ...options.localities])].sort());
      })
      .catch(() => {
        if (active) setError("Unable to load property options.");
      });
    return () => {
      active = false;
    };
  }, []);

  const open = (property?: Property) => {
    setEditing(property);
    setFormError("");
    setDraft(propertyDraft(property));
  };
  const save = async () => {
    if (!draft || busy || uploadProgress !== null) return;
    setBusy(true);
    setFormError("");
    try {
      const row = await api<Property>(
        editing ? `/properties/${editing._id}` : "/properties",
        editing ? "PATCH" : "POST",
        propertyPayload(draft, editing),
      );
      if (!editing) {
        setEditing(row);
        setDraft(propertyDraft(row));
        setNotice("Draft created. You can now add property images.");
      } else {
        setDraft(null);
        setNotice("Property updated.");
      }
      setRefresh((current) => current + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Unable to save property.");
    } finally {
      setBusy(false);
    }
  };
  const upload = async (files: File[]) => {
    if (!editing || !draft || uploadProgress !== null || !files.length) return;
    if (draft.photos.length + files.length > 20) {
      setFormError("A gallery can contain up to 20 images.");
      return;
    }
    setUploadProgress(0);
    setFormError("");
    const errors: string[] = [];
    for (const [index, file] of files.entries()) {
      try {
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          !file.size ||
          file.size > 6 * 1024 * 1024
        ) {
          throw new Error("Choose a non-empty JPEG, PNG or WebP up to 6 MB.");
        }
        const { assetKey } = await uploadPhoto(editing, file, (progress) =>
          setUploadProgress(Math.round((index * 100 + progress) / files.length)),
        );
        setDraft(
          (current) =>
            current && {
              ...current,
              photos: [
                ...current.photos,
                { assetKey, origin: "uploaded", alt: "", rightsConfirmed: true },
              ],
            },
        );
      } catch (e) {
        errors.push(`${file.name} — ${e instanceof Error ? e.message : "Upload failed."}`);
      }
    }
    setFormError(errors.join(" "));
    setUploadProgress(null);
  };

  const start = (property: Property, action: Action) => {
    setFormError("");
    setApproved(false);
    setPending({ property, action });
  };
  const perform = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setFormError("");
    try {
      await api(`/properties/${pending.property._id}/${pending.action}`, "POST", {
        revision: pending.property.revision,
        ...(pending.action === "publish" && approved && { approveUploadedPhotos: true }),
      });
      void queryClient.invalidateQueries({ queryKey: propertyCatalogueKey });
      setNotice("Property workflow updated.");
      setPending(undefined);
      setRefresh((current) => current + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Unable to update property.");
    } finally {
      setBusy(false);
    }
  };
  const needsApproval =
    pending?.action === "publish" &&
    pending.property.photos.some((photo) => photo.origin === "uploaded" && !photo.approvedAt);

  return (
    <LivePage
      title="Properties"
      description="Manage the property catalogue and review changes before publication."
      actions={
        can("properties.create") && (
          <Button onClick={() => open()}>
            <Plus /> Create property
          </Button>
        )
      }
    >
      <Toolbar>
        <SearchBox
          value={query}
          onChange={(value) => {
            setPage(1);
            setQuery(value);
          }}
          placeholder="Search by name or public ID"
        />
        <Choice
          aria-label="Status"
          value={state}
          onChange={(e) => {
            setPage(1);
            setState(e.target.value);
          }}
        >
          <option value="">All statuses</option>
          {states.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </Choice>
        <Choice
          aria-label="Locality"
          value={locality}
          onChange={(e) => {
            setPage(1);
            setLocality(e.target.value);
          }}
        >
          <option value="">All localities</option>
          {localityOptions.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </Choice>
      </Toolbar>
      <Feedback
        error={error}
        notice={notice}
        onDismiss={() => {
          setError("");
          setNotice("");
        }}
      />
      {loading ? (
        <Loading label="Loading properties…" />
      ) : !rows.length ? (
        <EmptyState
          title={query || state || locality ? "No matching properties" : "No properties yet"}
          description={
            query || state || locality
              ? "Try a different search or filter."
              : "Create the first draft to start the catalogue."
          }
        />
      ) : (
        <Table headers={["Photo", "Property", "Locality / zone", "Room types", "Status", ""]}>
          {rows.map((row) => (
            <tr key={row._id}>
              <td>
                <PropertyThumbnail property={row} />
              </td>
              <td>
                <Cell primary={row.name} secondary={row.publicId} />
              </td>
              <td>
                <Cell primary={row.locality} secondary={row.zone} />
              </td>
              <td>{row.roomOptions.join(", ") || "—"}</td>
              <td>
                <Badge>{row.state}</Badge>
              </td>
              <Actions>
                <Button size="sm" variant="ghost" onClick={() => setPreview(row)}>
                  Preview
                </Button>
                {row.state === "Draft" && can("properties.edit") && (
                  <Button size="sm" variant="outline" onClick={() => open(row)}>
                    Edit
                  </Button>
                )}
                {row.state === "Draft" && can("properties.review") && (
                  <Button size="sm" variant="outline" onClick={() => start(row, "review")}>
                    Review
                  </Button>
                )}
                {row.state === "Review" && can("properties.publish") && (
                  <Button size="sm" onClick={() => start(row, "publish")}>
                    Publish
                  </Button>
                )}
                {row.state !== "Draft" && can("properties.publish") && (
                  <Button size="sm" variant="outline" onClick={() => start(row, "return-to-draft")}>
                    Return to draft
                  </Button>
                )}
                {can("properties.archive") && (
                  <Button size="sm" variant="ghost" onClick={() => start(row, "archive")}>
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
        open={Boolean(draft)}
        wide
        title={editing ? "Edit property" : "Create property"}
        description="Draft changes stay private until a Super Admin publishes them."
        error={formError}
        busy={busy}
        disabled={uploadProgress !== null}
        onClose={() => {
          if (!busy && uploadProgress === null) setDraft(null);
        }}
        onSubmit={() => void save()}
        submitLabel={editing ? "Save changes" : "Save draft"}
      >
        {draft && (
          <PropertyEditor
            key={editing?._id ?? "new"}
            draft={draft}
            onChange={setDraft}
            property={editing}
            zones={zones}
            localityOptions={localityOptions}
            onUpload={(files) => void upload(files)}
            uploadProgress={uploadProgress}
          />
        )}
      </FormDialog>
      <FormDialog
        open={Boolean(preview)}
        wide
        title={preview?.name ?? "Property preview"}
        description={
          preview &&
          `${preview.locality}${preview.zone ? ` · ${preview.zone}` : ""} · ${preview.state}`
        }
        onClose={() => setPreview(undefined)}
      >
        {preview && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              {preview.photos.map((photo) => (
                <figure key={photo.assetKey} className="min-w-0">
                  <img
                    className="aspect-video w-full rounded object-cover"
                    src={staffPhotoUrl(preview, photo)}
                    alt={photo.alt}
                  />
                  <figcaption className="mt-1 break-words text-xs text-muted-foreground">
                    {photo.origin === "uploaded"
                      ? photo.approvedAt
                        ? "Approved upload"
                        : "Upload awaiting approval · publication rights confirmed"
                      : [photo.matchedHeading, photo.verifiedOn, photo.sourceUrl]
                          .filter(Boolean)
                          .join(" · ")}
                  </figcaption>
                </figure>
              ))}
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div>
                <dt className="font-medium">Room types</dt>
                <dd>{preview.roomOptions.join(", ") || "—"}</dd>
              </div>
              {[
                ["Landmark", preview.landmark],
                ["Monthly tier", preview.monthlyTier],
                [
                  "Stay guidance (months)",
                  preview.publishedStayMonths &&
                    `${preview.publishedStayMonths.min}–${preview.publishedStayMonths.max}`,
                ],
                [
                  "Monthly guidance (INR)",
                  preview.monthlyBand &&
                    `${Number(preview.monthlyBand.minPaise) / 100}–${Number(preview.monthlyBand.maxPaise) / 100}`,
                ],
                ["Property facts", preview.publishedFacts.join(" · ")],
                ["Property source", preview.sourceUrl],
                ["Source retrieval date", preview.retrievedOn],
                ...propertyNotes.map(([key, label]) => [label, preview[key]]),
              ].map(
                ([label, value]) =>
                  value && (
                    <div key={label}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="whitespace-pre-wrap break-words">{value}</dd>
                    </div>
                  ),
              )}
            </dl>
            {!!preview.provenance.length && (
              <ul
                aria-label="Field evidence"
                className="mt-4 space-y-1 text-sm text-muted-foreground"
              >
                {preview.provenance.map((entry) => (
                  <li className="break-words" key={entry.field}>
                    {[entry.field, entry.checkedOn, entry.sourceUrl, entry.note]
                      .filter(Boolean)
                      .join(" · ")}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </FormDialog>
      <FormDialog
        open={Boolean(pending)}
        title={pending ? labels[pending.action] : "Update property"}
        description={
          pending?.action === "publish"
            ? pending.property.verification?.origin === "manual" || !pending.property.sourceUrl
              ? "Manual property: Super Admin verification is recorded by the server during publication. Uploaded images must also be approved."
              : "Imported property: trusted source URL and dated evidence are required. Uploaded images must also be approved."
            : pending && confirmation[pending.action]
        }
        error={formError}
        busy={busy}
        disabled={Boolean(needsApproval && !approved)}
        onClose={() => {
          if (!busy) setPending(undefined);
        }}
        onSubmit={() => void perform()}
        submitLabel={pending ? labels[pending.action] : undefined}
      >
        <p className="font-medium">{pending?.property.name}</p>
        {needsApproval && (
          <label className="mt-3 flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={approved}
              onChange={(event) => setApproved(event.target.checked)}
            />
            I reviewed the uploaded images and approve them for public display.
          </label>
        )}
      </FormDialog>
    </LivePage>
  );
}
