import { useId, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bath,
  Car,
  Cctv,
  ChevronDown,
  Droplets,
  Dumbbell,
  GripVertical,
  ImageOff,
  Snowflake,
  Sparkles,
  Utensils,
  WashingMachine,
  Wifi,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Choice } from "@/features/admin/live/choice";
import { Field, FormGrid } from "@/features/admin/live/ui";
import { roomTypes } from "@/features/explore/domain/inventory";
import {
  amenityOptions,
  evidenceFields,
  policyChoices,
  propertyCategories,
  staffPhotoUrl,
  type Property,
  type PropertyDraft,
} from "./property-form";

const amenityIcons = {
  Wifi,
  Utensils,
  WashingMachine,
  Snowflake,
  Car,
  Sparkles,
  Cctv,
  ArrowUpDown,
  Dumbbell,
  Bath,
  Droplets,
};
const steps = [
  "Basic details",
  "Rooms and rent",
  "Amenities",
  "Rules and policies",
  "Photos",
] as const;

function Picker({
  label,
  items,
  selected,
  onSelect,
  multi = false,
}: {
  label: string;
  items: readonly string[];
  selected: readonly string[];
  onSelect: (value: string) => void;
  multi?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="w-full justify-between"
          aria-label={label}
        >
          {selected.length ? (multi ? `${selected.length} selected` : selected[0]) : label}
          <ChevronDown aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search options…" />
          <CommandList>
            <CommandEmpty>No matching options</CommandEmpty>
            {items.map((item) => (
              <CommandItem
                key={item}
                value={item}
                onSelect={() => {
                  onSelect(item);
                  if (!multi) setOpen(false);
                }}
              >
                {item}
                {selected.includes(item) && (
                  <span className="ml-auto" aria-label="Selected">
                    ✓
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="property-wizard-section">
      <div className="property-wizard-heading">
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      {children}
    </section>
  );
}
function Optional() {
  return <span className="property-wizard-optional">Optional</span>;
}

export function PropertyEditor({
  draft,
  onChange,
  property,
  zones,
  localityOptions,
  onUpload,
  uploadProgress,
}: {
  draft: PropertyDraft;
  onChange: (value: PropertyDraft) => void;
  property?: Property | undefined;
  zones: string[];
  localityOptions: string[];
  onUpload: (files: File[]) => void;
  uploadProgress: number | null;
}) {
  const fileId = useId();
  const [step, setStep] = useState(0);
  const [dragged, setDragged] = useState<number | null>(null);
  const [rights, setRights] = useState(false);
  const [supportingOpen, setSupportingOpen] = useState(false);
  const change = <K extends keyof PropertyDraft>(key: K, value: PropertyDraft[K]) =>
    onChange({ ...draft, [key]: value });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= draft.photos.length || from === to) return;
    const next = [...draft.photos];
    next.splice(to, 0, next.splice(from, 1)[0]!);
    change("photos", next);
  };
  const selectedZones = [...new Set([...zones, ...(draft.zone ? [draft.zone] : [])])];
  const selectedLocalities = [
    ...new Set([...localityOptions, ...(draft.locality ? [draft.locality] : [])]),
  ];
  const allowUpload = Boolean(property && rights && uploadProgress === null);
  const isImported = draft.verificationOrigin === "imported";
  const policyField = (
    key: "houseRules" | "policy" | "depositTerms" | "cancellationTerms",
    label: string,
  ) => {
    const choices = policyChoices[key] as readonly string[];
    const current = draft[key];
    const selected = choices.includes(current) ? current : "";
    return (
      <Field label={label}>
        <Choice
          aria-label={label}
          value={selected}
          onChange={(event) => change(key, event.target.value)}
        >
          <option value="">Choose an option</option>
          {!selected && current && <option value={current}>{current}</option>}
          {choices.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </Choice>
      </Field>
    );
  };
  return (
    <div className="property-wizard">
      <div className="property-wizard-progress" aria-label="Property form steps">
        {steps.map((label, index) => (
          <button
            key={label}
            type="button"
            className={index === step ? "is-current" : index < step ? "is-complete" : ""}
            onClick={() => setStep(index)}
          >
            <span>{index + 1}</span>
            <strong>{label}</strong>
          </button>
        ))}
      </div>
      <p className="property-wizard-required">
        <span aria-hidden>*</span> Required to save · <Optional />
      </p>
      {step === 0 && (
        <Section
          title="Basic details"
          description="Tell us where this property is and what to call it."
        >
          <FormGrid>
            <Field label="Property name">
              <Input
                autoFocus
                value={draft.name}
                onChange={(event) => change("name", event.target.value)}
              />
            </Field>
            <Field label="Property category">
              <Picker
                label="Choose a category"
                items={[...propertyCategories]}
                selected={draft.category ? [draft.category] : []}
                onSelect={(value) => change("category", value)}
              />
            </Field>
            <Field label="Locality">
              <Picker
                label="Search locality"
                items={selectedLocalities}
                selected={draft.locality ? [draft.locality] : []}
                onSelect={(value) => change("locality", value)}
              />
            </Field>
            <Field
              label="Zone"
              hint={!zones.length ? "Operational zones are configured in Settings." : undefined}
            >
              <Choice
                value={draft.zone}
                aria-label="Zone"
                onChange={(event) => change("zone", event.target.value)}
              >
                <option value="">Choose a zone</option>
                {selectedZones.map((zone) => (
                  <option key={zone}>{zone}</option>
                ))}
              </Choice>
            </Field>
            <Field label="Nearby landmark">
              <Input
                value={draft.landmark}
                onChange={(event) => change("landmark", event.target.value)}
              />
              <Optional />
            </Field>
          </FormGrid>
        </Section>
      )}
      {step === 1 && (
        <Section
          title="Rooms and rent"
          description="Add the room types and rent guidance you have verified."
        >
          <Field label="Room types">
            <Picker
              label="Choose room types"
              items={[
                ...new Set([...roomTypes, ...(property?.roomOptions ?? []), ...draft.roomOptions]),
              ]}
              selected={draft.roomOptions}
              onSelect={(value) =>
                change(
                  "roomOptions",
                  draft.roomOptions.includes(value)
                    ? draft.roomOptions.filter((room) => room !== value)
                    : [...draft.roomOptions, value],
                )
              }
              multi
            />
          </Field>
          <div className="property-wizard-chips">
            {draft.roomOptions.map((room) => (
              <Button
                key={room}
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  change(
                    "roomOptions",
                    draft.roomOptions.filter((value) => value !== room),
                  )
                }
              >
                {room}
                <X />
              </Button>
            ))}
          </div>
          <FormGrid>
            <Field label="Monthly rent label">
              <Input
                placeholder="Example: BASIC PLUS"
                value={draft.monthlyTier}
                onChange={(event) => change("monthlyTier", event.target.value)}
              />
              <Optional />
            </Field>
            <Field label="Minimum stay (months)">
              <Input
                type="number"
                min="1"
                value={draft.minimumStay}
                onChange={(event) => change("minimumStay", event.target.value)}
              />
              <Optional />
            </Field>
            <Field label="Maximum stay (months)">
              <Input
                type="number"
                min="1"
                value={draft.maximumStay}
                onChange={(event) => change("maximumStay", event.target.value)}
              />
              <Optional />
            </Field>
            <Field label="Lowest monthly rent (INR)">
              <Input
                inputMode="decimal"
                value={draft.minimumPrice}
                onChange={(event) => change("minimumPrice", event.target.value)}
              />
              <Optional />
            </Field>
            <Field label="Highest monthly rent (INR)">
              <Input
                inputMode="decimal"
                value={draft.maximumPrice}
                onChange={(event) => change("maximumPrice", event.target.value)}
              />
              <Optional />
            </Field>
          </FormGrid>
        </Section>
      )}
      {step === 2 && (
        <Section
          title="Amenities"
          description="Select only amenities you have verified for this property. Nothing is selected automatically."
        >
          <div className="property-amenity-grid">
            {amenityOptions.map(([label, icon]) => {
              const Icon = amenityIcons[icon as keyof typeof amenityIcons];
              const active = draft.amenities.includes(label);
              return (
                <button
                  key={label}
                  type="button"
                  className={`property-amenity-card ${active ? "is-selected" : ""}`}
                  aria-pressed={active}
                  onClick={() =>
                    change(
                      "amenities",
                      active
                        ? draft.amenities.filter((item) => item !== label)
                        : [...draft.amenities, label],
                    )
                  }
                >
                  <Icon aria-hidden />
                  <span>{label}</span>
                  {active && <span className="property-amenity-check">✓</span>}
                </button>
              );
            })}
          </div>
          <Field label="Additional amenities">
            <Textarea
              placeholder="Anything else verified for this property"
              value={draft.additionalAmenities}
              maxLength={1000}
              onChange={(event) => change("additionalAmenities", event.target.value)}
            />
            <Optional />
          </Field>
          <Field label="Published property facts">
            <div className="property-facts-list">
              {draft.publishedFacts
                .filter(
                  (fact) =>
                    !fact.startsWith("Category: ") &&
                    !fact.startsWith("Amenity: ") &&
                    !fact.startsWith("Amenities: "),
                )
                .map((fact, index) => (
                  <div key={`${fact}-${index}`} className="property-fact-row">
                    <Input
                      aria-label={`Property fact ${index + 1}`}
                      value={fact}
                      maxLength={200}
                      onChange={(event) => {
                        const values = [...draft.publishedFacts];
                        const position = values.indexOf(fact);
                        if (position >= 0) values[position] = event.target.value;
                        change("publishedFacts", values);
                      }}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove property fact ${index + 1}`}
                      onClick={() =>
                        change(
                          "publishedFacts",
                          draft.publishedFacts.filter((item) => item !== fact),
                        )
                      }
                    >
                      <X />
                    </Button>
                  </div>
                ))}
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => change("publishedFacts", [...draft.publishedFacts, ""])}
            >
              Add fact
            </Button>
            <Optional />
          </Field>
        </Section>
      )}
      {step === 3 && (
        <Section
          title="Rules and policies"
          description="Use the simple options where they fit. Add detail only when needed."
        >
          <FormGrid>
            {policyField("houseRules", "House rules")}
            {policyField("policy", "Property policy")}
            {policyField("depositTerms", "Deposit")}
            {policyField("cancellationTerms", "Cancellation")}
          </FormGrid>
          <Field label="Additional policy details">
            <Textarea
              placeholder="Optional details for staff and customers"
              value={draft.policyDetails}
              maxLength={2000}
              onChange={(event) => change("policyDetails", event.target.value)}
            />
            <Optional />
          </Field>
          <details
            className="property-supporting"
            open={supportingOpen}
            onToggle={(event) => setSupportingOpen(event.currentTarget.open)}
          >
            <summary>
              Supporting information <span>Source and verification fields</span>
            </summary>
            <div className="property-supporting-body">
              {!isImported && (
                <p className="property-wizard-note">
                  Manual property: no external URL or retrieval date is required. A Super Admin
                  verifies the property during publication.
                </p>
              )}
              {isImported && (
                <FormGrid>
                  <Field label="Verified property source URL">
                    <Input
                      type="url"
                      value={draft.sourceUrl}
                      onChange={(event) => change("sourceUrl", event.target.value)}
                    />
                  </Field>
                  <Field label="Source retrieval date">
                    <Input
                      type="date"
                      value={draft.retrievedOn}
                      onChange={(event) => change("retrievedOn", event.target.value)}
                    />
                  </Field>
                </FormGrid>
              )}
              {isImported &&
                draft.provenance.map((entry, index) => (
                  <fieldset key={index}>
                    <legend>Evidence {index + 1}</legend>
                    <FormGrid>
                      <Field label="Field">
                        <Choice
                          aria-label={`Evidence field ${index + 1}`}
                          value={entry.field}
                          onChange={(event) =>
                            change(
                              "provenance",
                              draft.provenance.map((item, position) =>
                                position === index ? { ...item, field: event.target.value } : item,
                              ),
                            )
                          }
                        >
                          <option value="">Choose field</option>
                          {evidenceFields.map(([key, label]) => (
                            <option key={key} value={key}>
                              {label}
                            </option>
                          ))}
                        </Choice>
                      </Field>
                      <Field label="Checked on">
                        <Input
                          type="date"
                          value={entry.checkedOn}
                          onChange={(event) =>
                            change(
                              "provenance",
                              draft.provenance.map((item, position) =>
                                position === index
                                  ? { ...item, checkedOn: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </Field>
                      <Field label="Evidence URL" wide>
                        <Input
                          type="url"
                          value={entry.sourceUrl}
                          onChange={(event) =>
                            change(
                              "provenance",
                              draft.provenance.map((item, position) =>
                                position === index
                                  ? { ...item, sourceUrl: event.target.value }
                                  : item,
                              ),
                            )
                          }
                        />
                      </Field>
                    </FormGrid>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        change(
                          "provenance",
                          draft.provenance.filter((_, position) => position !== index),
                        )
                      }
                    >
                      Remove evidence
                    </Button>
                  </fieldset>
                ))}
              {isImported && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    change("provenance", [
                      ...draft.provenance,
                      { field: "", sourceUrl: "", checkedOn: "" },
                    ])
                  }
                >
                  Add supporting evidence
                </Button>
              )}
            </div>
          </details>
        </Section>
      )}
      {step === 4 && (
        <Section
          title="Photos"
          description="Add property photos, set a cover image, and describe each image."
        >
          {!property ? (
            <p className="property-wizard-note">
              Save the draft first. You can then add private photos without leaving this form.
            </p>
          ) : (
            <>
              <label className="property-rights">
                <input
                  type="checkbox"
                  checked={rights}
                  onChange={(event) => setRights(event.target.checked)}
                />{" "}
                I have permission to publish files uploaded for this property.
              </label>
              <div
                className="property-upload-zone"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  if (allowUpload) onUpload(Array.from(event.dataTransfer.files));
                }}
              >
                <label htmlFor={fileId}>
                  Drop JPEG, PNG or WebP files here, or browse. Up to 6 MB each.
                </label>
                <Input
                  id={fileId}
                  disabled={!allowUpload}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={(event) => {
                    onUpload(Array.from(event.target.files ?? []));
                    event.target.value = "";
                  }}
                />
                {uploadProgress !== null && (
                  <progress value={uploadProgress} max="100" aria-label="Photo upload progress" />
                )}
              </div>
              <div className="property-photo-grid">
                {draft.photos.map((photo, index) => (
                  <article
                    key={photo.assetKey}
                    className="property-photo-card"
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragged !== null) move(dragged, index);
                      setDragged(null);
                    }}
                  >
                    <div className="property-photo-preview">
                      <img
                        src={staffPhotoUrl(property, photo)}
                        alt={photo.alt || `Photo ${index + 1}`}
                      />
                      {index === 0 && <span>Cover image</span>}
                    </div>
                    <Input
                      aria-label={`Alt text for photo ${index + 1}`}
                      placeholder="Describe this photo"
                      value={photo.alt}
                      maxLength={300}
                      onChange={(event) =>
                        change(
                          "photos",
                          draft.photos.map((item, position) =>
                            position === index ? { ...item, alt: event.target.value } : item,
                          ),
                        )
                      }
                    />
                    <div className="property-photo-actions">
                      <span
                        draggable
                        onDragStart={() => setDragged(index)}
                        className="cursor-grab"
                        aria-label="Drag to reorder"
                      >
                        <GripVertical size={16} />
                      </span>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={index === 0}
                        aria-label={`Move photo ${index + 1} earlier`}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={index === draft.photos.length - 1}
                        aria-label={`Move photo ${index + 1} later`}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove photo ${index + 1}`}
                        onClick={() =>
                          change(
                            "photos",
                            draft.photos.filter((item) => item.assetKey !== photo.assetKey),
                          )
                        }
                      >
                        <X />
                      </Button>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </Section>
      )}
      <div className="property-wizard-actions">
        <Button
          type="button"
          variant="outline"
          disabled={step === 0}
          onClick={() => setStep((value) => value - 1)}
        >
          Back
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => setStep((value) => Math.min(steps.length - 1, value + 1))}
        >
          {step === steps.length - 1 ? "Review" : "Next"}
        </Button>
      </div>
    </div>
  );
}

export function PropertyThumbnail({ property }: { property: Property }) {
  const url = property.photos[0] && staffPhotoUrl(property, property.photos[0]);
  return url ? (
    <img className="h-12 w-16 rounded-md object-cover" src={url} alt="" loading="lazy" />
  ) : (
    <div className="grid h-12 w-16 place-items-center rounded-md bg-muted" aria-label="No photo">
      <ImageOff size={16} />
    </div>
  );
}
