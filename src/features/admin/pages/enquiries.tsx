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
  OperatorSelect,
  PageHeading,
  PropertySelect,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import { blankEnquiry, parseEnquiry } from "@/features/admin/domain/enquiry";
import { matchingEnquiries } from "@/features/admin/domain/reporting";
import { type Enquiry, stages } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { addNights, nights } from "@/lib/stay-dates";
import { Link } from "@tanstack/react-router";
import { Archive, ArrowRight, Columns3, List, Pencil } from "lucide-react";
import { useState } from "react";

export function EnquiriesPage() {
  const { w, filters, dispatch } = useAdmin();
  const [draft, setDraft] = useState<Enquiry | null>(null);
  const [paste, setPaste] = useState("");
  const [board, setBoard] = useState(false);
  const [archive, setArchive] = useState<Enquiry | null>(null);
  const rows = matchingEnquiries(w, filters);
  const update = (key: keyof Enquiry, value: unknown) =>
    draft && setDraft({ ...draft, [key]: value });
  const open = (e: Enquiry) => {
    setDraft(structuredClone(e));
    setPaste("");
  };
  const actions = (e: Enquiry) => (
    <div className="ops-row-actions">
      <ActionIcon title={`Edit ${e.alias}`} onClick={() => open(e)}>
        <Pencil />
      </ActionIcon>
      <ActionIcon title={`Archive ${e.alias}`} onClick={() => setArchive(e)}>
        <Archive />
      </ActionIcon>
      {["New", "Quote"].includes(e.stage) && (
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            dispatch({
              type: "enquiry",
              value: { ...e, stage: e.stage === "New" ? "Qualified" : "Follow-up" },
            })
          }
        >
          {e.stage === "New" ? "Qualify" : "Follow up"}
        </Button>
      )}
    </div>
  );
  return (
    <>
      <PageHeading
        eyebrow="MANUAL CAPTURE"
        title="Enquiries"
        description="Synthetic enquiries only. No WhatsApp ingestion or outbound sending."
        action={<CreateButton label="Capture enquiry" onClick={() => open(blankEnquiry())} />}
      />
      <Toolbar />
      <div className="ops-subbar">
        <span>{rows.length} enquiries</span>
        <div className="flex gap-1">
          <ActionIcon title="Table view" onClick={() => setBoard(false)}>
            <List />
          </ActionIcon>
          <ActionIcon title="Kanban view" onClick={() => setBoard(true)}>
            <Columns3 />
          </ActionIcon>
          <Button asChild variant="outline">
            <Link to="/admin/quotes">
              Build a quote <ArrowRight />
            </Link>
          </Button>
        </div>
      </div>
      {!rows.length ? (
        <Empty title="No matching enquiries" />
      ) : board ? (
        <div className="ops-kanban">
          {stages.map((stage) => (
            <section key={stage}>
              <h3>
                {stage}
                <Status>{rows.filter((e) => e.stage === stage).length}</Status>
              </h3>
              {rows
                .filter((e) => e.stage === stage)
                .map((e) => (
                  <article key={e.id}>
                    <strong>{e.alias}</strong>
                    <p>
                      {w.properties.find((p) => p.id === e.propertyId)?.name ?? "Property unknown"}
                    </p>
                    <small>
                      {e.from || "Dates unknown"} · {e.owner || "Unassigned"}
                    </small>
                    {actions(e)}
                  </article>
                ))}
            </section>
          ))}
        </div>
      ) : (
        <Table
          headers={[
            "Enquiry",
            "Property / dates",
            "Guests / budget",
            "Stage / consent",
            "Owner / source",
            "Actions",
          ]}
        >
          {rows.map((e) => (
            <tr key={e.id}>
              <td>
                <strong>{e.alias}</strong>
                <small>{e.purpose || "Purpose unknown"}</small>
              </td>
              <td>
                {w.properties.find((p) => p.id === e.propertyId)?.name ?? "Unknown"}
                <small>
                  {e.from || "Unknown"} → {e.to || "Unknown"} · {nights(e.from, e.to) || "?"} nights
                </small>
              </td>
              <td>
                {e.guests} guest(s)
                <small>
                  <Money value={e.budget} />
                </small>
              </td>
              <td>
                <Status>{e.stage}</Status>
                <small>Consent: {e.consent}</small>
              </td>
              <td>
                {e.owner || "Unassigned"}
                <small>{e.channel}</small>
              </td>
              <td>{actions(e)}</td>
            </tr>
          ))}
        </Table>
      )}
      <Editor
        open={Boolean(draft)}
        title="Capture / edit synthetic enquiry"
        onClose={() => setDraft(null)}
        onSave={() => {
          if (draft && dispatch({ type: "enquiry", value: draft })) setDraft(null);
        }}
        wide
      >
        {draft && (
          <>
            <Field label="Paste structured training request (never real PII)">
              <Textarea
                value={paste}
                onChange={(e) => setPaste(e.target.value)}
                placeholder={
                  "Property: Training House A\nRoom type: Private\nCheck-in: YYYY-MM-DD\nDuration: 5 nights\nGuests: 1"
                }
              />
            </Field>
            <Button
              variant="outline"
              onClick={() => setDraft({ ...draft, ...parseEnquiry(paste, w) })}
            >
              Parse editable fields
            </Button>
            <div className="ops-form-grid mt-4">
              <Field label="Synthetic guest alias">
                <Input value={draft.alias} onChange={(e) => update("alias", e.target.value)} />
              </Field>
              <Field label="Property">
                <PropertySelect
                  value={draft.propertyId}
                  onChange={(propertyId) => {
                    const p = w.properties.find((p) => p.id === propertyId);
                    setDraft({
                      ...draft,
                      propertyId,
                      area: p?.locality ?? "",
                      room: p?.rooms[0] ?? "",
                    });
                  }}
                />
              </Field>
              <Field label="Area">
                <Input value={draft.area} onChange={(e) => update("area", e.target.value)} />
              </Field>
              <Field label="Room type">
                <select value={draft.room} onChange={(e) => update("room", e.target.value)}>
                  <option value="">Unknown</option>
                  {w.properties
                    .find((p) => p.id === draft.propertyId)
                    ?.rooms.map((room) => (
                      <option key={room}>{room}</option>
                    ))}
                </select>
              </Field>
              <Field label="Check-in">
                <Input
                  type="date"
                  value={draft.from}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      from: e.target.value,
                      to: addNights(e.target.value, nights(draft.from, draft.to) || 5),
                    })
                  }
                />
              </Field>
              <Field label="Duration (5–28 nights)">
                <Input
                  type="number"
                  min="5"
                  max="28"
                  value={nights(draft.from, draft.to) || ""}
                  onChange={(e) => update("to", addNights(draft.from, Number(e.target.value)))}
                />
                <small>1 month = 28 nights</small>
              </Field>
              <Field label="Check-out">
                <Input
                  type="date"
                  value={draft.to}
                  onChange={(e) => update("to", e.target.value)}
                />
              </Field>
              <Field label="Guests">
                <Input
                  type="number"
                  min="1"
                  value={draft.guests}
                  onChange={(e) => update("guests", Number(e.target.value))}
                />
              </Field>
              <Field label="Total budget INR (optional)">
                <Input
                  type="number"
                  min="0"
                  value={draft.budget ?? ""}
                  onChange={(e) => update("budget", e.target.value ? Number(e.target.value) : null)}
                />
              </Field>
              <Field label="Purpose">
                <Input value={draft.purpose} onChange={(e) => update("purpose", e.target.value)} />
              </Field>
              <Field label="Assigned operator">
                <OperatorSelect value={draft.owner} onChange={(owner) => update("owner", owner)} />
              </Field>
              <Field label="Channel">
                <select value={draft.channel} onChange={(e) => update("channel", e.target.value)}>
                  {[
                    "WhatsApp manual",
                    "Phone manual",
                    "Owner referral",
                    "Employer request",
                    "Unknown",
                  ].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Consent">
                <select value={draft.consent} onChange={(e) => update("consent", e.target.value)}>
                  {["Unknown", "Recorded", "Declined"].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Stage">
                <select value={draft.stage} onChange={(e) => update("stage", e.target.value)}>
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="Exception / lost reason">
                <Textarea value={draft.reason} onChange={(e) => update("reason", e.target.value)} />
              </Field>
              <Field label="Canonical property link (no personal data)">
                <Input
                  value={draft.propertyLink}
                  onChange={(e) => update("propertyLink", e.target.value)}
                />
              </Field>
            </div>
          </>
        )}
      </Editor>
      <Confirm
        open={Boolean(archive)}
        title="Archive enquiry?"
        description="Local history remains. Active reservations must be resolved first."
        onClose={() => setArchive(null)}
        onConfirm={() => {
          if (archive && dispatch({ type: "archive", collection: "enquiries", id: archive.id }))
            setArchive(null);
        }}
      />
    </>
  );
}
