import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  ActionIcon,
  Confirm,
  CreateButton,
  Editor,
  Empty,
  Field,
  Money,
  PageHeading,
  PropertyPreview,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import {
  type Property,
  blankProperty,
  completeness,
} from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { id } from "@/lib/record-id";
import { today } from "@/lib/stay-dates";
import { Archive, Copy, Eye, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

export function PropertiesPage() {
  const { w, filters, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Property | null>(null);
  const [archive, setArchive] = useState<Property | null>(null);
  const [preview, setPreview] = useState<Property | null>(null);
  const [all, setAll] = useState(false);
  const [review, setReview] = useState(false);
  const rows = w.properties.filter(
    (p) =>
      (all || !p.archived) &&
      (!review || p.state === "Review") &&
      (!filters.zone || p.zone === filters.zone) &&
      (!filters.property || p.id === filters.property) &&
      p.name.toLowerCase().includes(filters.query.toLowerCase()),
  );
  const update = (field: keyof Property, value: unknown) => {
    if (!draft) return;
    setDraft({
      ...draft,
      [field]: value,
      provenance: {
        ...draft.provenance,
        [field]: {
          source: "Local synthetic entry",
          checked: today(),
          note: "Training only — no public verification",
        },
      },
    });
  };
  const save = () => {
    if (draft && dispatch({ type: "property", value: draft })) setDraft(null);
  };
  return (
    <>
      <PageHeading
        eyebrow="LOCAL TRAINING"
        title="Properties"
        description="Browser-local training drafts and publication status. Changes stay in this browser and never reach the public catalogue."
        action={<CreateButton label="Create property" onClick={() => setDraft(blankProperty())} />}
      />
      <Toolbar />
      <div className="ops-subbar">
        <label>
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Include
          archived
        </label>
        <label>
          <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />{" "}
          Review queue
        </label>
        <span>{rows.length} properties</span>
      </div>
      {rows.length ? (
        <Table
          headers={[
            "Property",
            "Locality / zone",
            "Rooms",
            "PG tier / month",
            "Completeness",
            "Local state",
            "Actions",
          ]}
        >
          {rows.map((p) => (
            <tr key={p.id}>
              <td>
                <strong>{p.name}</strong>
                <small>{p.sourceUrl || "Source not supplied"}</small>
              </td>
              <td>
                {p.locality}
                <small>{p.zone}</small>
              </td>
              <td>{p.rooms.join(", ")}</td>
              <td>
                {p.pgTier || "Unknown"}
                <small>
                  <Money value={p.pgMin} /> – <Money value={p.pgMax} />
                </small>
              </td>
              <td>
                <progress max={100} value={completeness(p).percent} />
                <small>
                  {completeness(p).percent}% · {Object.keys(p.provenance).length} field sources
                </small>
              </td>
              <td>
                <Status>{p.archived ? "Archived" : p.state}</Status>
              </td>
              <td>
                <div className="ops-row-actions">
                  <ActionIcon title={`Edit ${p.name}`} onClick={() => setDraft(structuredClone(p))}>
                    <Pencil />
                  </ActionIcon>
                  <ActionIcon
                    title={`Duplicate ${p.name}`}
                    onClick={() => {
                      const next = {
                        ...structuredClone(p),
                        id: id("property"),
                        name: p.name + " copy",
                        state: "Draft" as const,
                        archived: false,
                        photos: [],
                        catalogueId: "",
                      };
                      dispatch({ type: "property", value: next });
                    }}
                  >
                    <Copy />
                  </ActionIcon>
                  <ActionIcon title={`Preview ${p.name}`} onClick={() => setPreview(p)}>
                    <Eye />
                  </ActionIcon>
                  <ActionIcon
                    title={`Archive ${p.name}`}
                    disabled={p.archived}
                    onClick={() => setArchive(p)}
                  >
                    <Archive />
                  </ActionIcon>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No matching properties">
          <Button variant="outline" onClick={() => setDraft(blankProperty())}>
            Create local property
          </Button>
        </Empty>
      )}
      <Editor
        open={Boolean(draft)}
        title={w.properties.some((p) => p.id === draft?.id) ? "Edit property" : "Create property"}
        onClose={() => setDraft(null)}
        onSave={save}
        wide
      >
        {draft && (
          <>
            <div className="ops-form-grid">
              <Field label="Property name (synthetic)">
                <Input value={draft.name} onChange={(e) => update("name", e.target.value)} />
              </Field>
              <Field label="Locality">
                <Input
                  value={draft.locality}
                  onChange={(e) => update("locality", e.target.value)}
                />
              </Field>
              <Field label="Zone">
                <select value={draft.zone} onChange={(e) => update("zone", e.target.value)}>
                  {w.settings.zones.map((z) => (
                    <option key={z}>{z}</option>
                  ))}
                </select>
              </Field>
              <Field label="Landmark (training / verified source)">
                <Input
                  value={draft.landmark}
                  onChange={(e) => update("landmark", e.target.value)}
                />
              </Field>
              <Field label="Room types (comma separated)">
                <Input
                  value={draft.rooms.join(", ")}
                  onChange={(e) =>
                    update(
                      "rooms",
                      e.target.value
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    )
                  }
                />
              </Field>
              <Field label="Source URL">
                <Input
                  value={draft.sourceUrl}
                  onChange={(e) => update("sourceUrl", e.target.value)}
                />
              </Field>
              <Field label="Customer catalogue ID (optional, existing only)">
                <Input
                  value={draft.catalogueId}
                  onChange={(e) => update("catalogueId", e.target.value)}
                />
              </Field>
              <Field label="Local publication state">
                <select value={draft.state} onChange={(e) => update("state", e.target.value)}>
                  {["Draft", "Review", "Published"].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Amenities">
                <Textarea
                  value={draft.amenities}
                  onChange={(e) => update("amenities", e.target.value)}
                />
              </Field>
              <Field label="House rules">
                <Textarea value={draft.rules} onChange={(e) => update("rules", e.target.value)} />
              </Field>
              <Field label="Check-in / out policy">
                <Input value={draft.policy} onChange={(e) => update("policy", e.target.value)} />
              </Field>
              <Field label="Deposit terms">
                <Input
                  value={draft.depositTerms}
                  onChange={(e) => update("depositTerms", e.target.value)}
                />
              </Field>
              <Field label="Written cancellation terms">
                <Textarea
                  value={draft.cancellation}
                  onChange={(e) => update("cancellation", e.target.value)}
                />
              </Field>
              <Field label="Published PG tier (not xplore quote)">
                <Input value={draft.pgTier} onChange={(e) => update("pgTier", e.target.value)} />
              </Field>
              <Field label="PG monthly minimum (INR)">
                <Input
                  type="number"
                  min="0"
                  value={draft.pgMin ?? ""}
                  onChange={(e) =>
                    update("pgMin", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
              <Field label="PG monthly maximum (INR)">
                <Input
                  type="number"
                  min="0"
                  value={draft.pgMax ?? ""}
                  onChange={(e) =>
                    update("pgMax", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </Field>
            </div>
            <h3>Own property gallery</h3>
            <p className="fine-print">
              Use training-only images you own. No catalogue images are borrowed. Images remain in
              this browser (2 MB maximum each).
            </p>
            <Field label="Add own training photos">
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                onChange={async (e) => {
                  for (const file of Array.from(e.target.files ?? [])) {
                    if (
                      file.size > 2_000_000 ||
                      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
                    )
                      continue;
                    const data = await new Promise<string>((resolve) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result));
                      reader.readAsDataURL(file);
                    });
                    setDraft((current) =>
                      current
                        ? {
                            ...current,
                            photos: [
                              ...current.photos,
                              {
                                id: id("photo"),
                                data,
                                alt: "",
                                source: "Local owned training upload",
                              },
                            ],
                          }
                        : null,
                    );
                  }
                }}
              />
            </Field>
            <div className="ops-photo-grid">
              {draft.photos.map((photo) => (
                <div key={photo.id}>
                  <img src={photo.data} alt={photo.alt || "Training photo awaiting alt text"} />
                  <Input
                    aria-label="Photo alt text"
                    placeholder="Photo alt text"
                    value={photo.alt}
                    onChange={(e) =>
                      update(
                        "photos",
                        draft.photos.map((x) =>
                          x.id === photo.id ? { ...x, alt: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <Input
                    aria-label="Photo provenance"
                    value={photo.source}
                    onChange={(e) =>
                      update(
                        "photos",
                        draft.photos.map((x) =>
                          x.id === photo.id ? { ...x, source: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <ActionIcon
                    title="Remove training photo"
                    onClick={() =>
                      update(
                        "photos",
                        draft.photos.filter((x) => x.id !== photo.id),
                      )
                    }
                  >
                    <Trash2 />
                  </ActionIcon>
                </div>
              ))}
            </div>
            <h3>Field provenance</h3>
            <div className="ops-provenance">
              {(
                [
                  "name",
                  "zone",
                  "locality",
                  "landmark",
                  "rooms",
                  "amenities",
                  "rules",
                  "policy",
                  "pgTier",
                  "pgMin",
                  "pgMax",
                  "depositTerms",
                  "cancellation",
                  "photos",
                ] as const
              ).map((field) => (
                <div key={field}>
                  <strong>{field}</strong>
                  <Input
                    aria-label={`${field} source`}
                    placeholder="Exact source or local synthetic entry"
                    value={draft.provenance[field]?.source ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        provenance: {
                          ...draft.provenance,
                          [field]: {
                            source: e.target.value,
                            checked: draft.provenance[field]?.checked ?? today(),
                            note: draft.provenance[field]?.note ?? "",
                          },
                        },
                      })
                    }
                  />
                  <Input
                    aria-label={`${field} checked date`}
                    type="date"
                    value={draft.provenance[field]?.checked ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        provenance: {
                          ...draft.provenance,
                          [field]: {
                            source: draft.provenance[field]?.source ?? "",
                            checked: e.target.value,
                            note: draft.provenance[field]?.note ?? "",
                          },
                        },
                      })
                    }
                  />
                  <Input
                    aria-label={`${field} source note`}
                    placeholder="Source scope / unknown"
                    value={draft.provenance[field]?.note ?? ""}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        provenance: {
                          ...draft.provenance,
                          [field]: {
                            source: draft.provenance[field]?.source ?? "",
                            checked: draft.provenance[field]?.checked ?? "",
                            note: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </div>
              ))}
            </div>
          </>
        )}
      </Editor>
      <Confirm
        open={Boolean(archive)}
        title="Archive this local property?"
        description="Existing history is retained. Resolve active reservations first. Undo is available after this action."
        onClose={() => setArchive(null)}
        onConfirm={() => {
          if (archive && dispatch({ type: "archive", collection: "properties", id: archive.id }))
            setArchive(null);
        }}
      />
      <PropertyPreview property={preview} onClose={() => setPreview(null)} />
    </>
  );
}
