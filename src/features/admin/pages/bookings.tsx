import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toolbar } from "@/features/admin/components/admin-layout";
import {
  Confirm,
  Editor,
  Empty,
  Field,
  Money,
  PageHeading,
  Status,
  Table,
} from "@/features/admin/components/admin-ui";
import { matchingEnquiries } from "@/features/admin/domain/reporting";
import type { Booking, Quote } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { addNights, nights } from "@/lib/stay-dates";
import { useState } from "react";

export function BookingsPage() {
  const { w, filters, dispatch } = useAdmin();
  const [confirm, setConfirm] = useState<Quote | null>(null);
  const [edit, setEdit] = useState<Booking | null>(null);
  const [mode, setMode] = useState<"extend" | "cancel">("extend");
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const enquiryIds = new Set(matchingEnquiries(w, filters).map((e) => e.id));
  const rows = w.bookings.filter((b) => !b.archived && enquiryIds.has(b.enquiryId));
  const available = w.quotes.filter(
    (q) =>
      q.approved &&
      !q.archived &&
      !w.bookings.some((b) => b.enquiryId === q.enquiryId && b.status !== "Cancelled"),
  );
  return (
    <>
      <PageHeading
        eyebrow="EXPLICIT RESERVATIONS"
        title="Bookings"
        description="Training confirmations only. Unknown inventory and overlapping holds cannot be reserved."
      />
      <Toolbar />
      <h2 className="ops-section-title">Approved quotes awaiting local confirmation</h2>
      {available.length ? (
        <div className="ops-approval-list">
          {available.map((q) => (
            <div key={q.id}>
              <span>
                {w.enquiries.find((e) => e.id === q.enquiryId)?.alias} · v{q.version} ·{" "}
                <Money value={q.total} />
              </span>
              <Button variant="outline" onClick={() => setConfirm(q)}>
                Confirm reservation locally
              </Button>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No approved quotes awaiting confirmation" />
      )}
      <h2 className="ops-section-title">Reservations</h2>
      {rows.length ? (
        <Table headers={["Guest alias / room", "Dates", "Status", "Actions"]}>
          {rows.map((b) => (
            <tr key={b.id}>
              <td>
                <strong>{w.enquiries.find((e) => e.id === b.enquiryId)?.alias}</strong>
                <small>
                  {w.units.find((u) => u.id === b.unitId)?.name} · quantity {b.quantity}
                </small>
              </td>
              <td>
                {b.from} → {b.to}
                <small>{nights(b.from, b.to)} nights</small>
              </td>
              <td>
                <Status>{b.status}</Status>
                <small>{b.reason}</small>
              </td>
              <td>
                <div className="ops-row-actions">
                  {b.status === "Confirmed" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        dispatch({
                          type: "booking",
                          id: b.id,
                          status: "Checked-in",
                          reason: "Explicit training arrival action",
                        })
                      }
                    >
                      Check in
                    </Button>
                  )}
                  {b.status === "Checked-in" && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        dispatch({
                          type: "booking",
                          id: b.id,
                          status: "Checked-out",
                          reason: "Explicit training departure action",
                        })
                      }
                    >
                      Check out
                    </Button>
                  )}
                  {["Confirmed", "Checked-in"].includes(b.status) && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEdit(b);
                          setMode("extend");
                          setTo(addNights(b.to, 1));
                          setReason("");
                        }}
                      >
                        Extend
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setEdit(b);
                          setMode("cancel");
                          setReason("");
                        }}
                      >
                        Cancel booking
                      </Button>
                    </>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </Table>
      ) : (
        <Empty title="No locally confirmed reservations" />
      )}
      <Confirm
        open={Boolean(confirm)}
        title="Confirm local training reservation?"
        description="Rechecks every date for capacity conflicts. This creates a local hold only, not a customer confirmation."
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm && dispatch({ type: "confirm", quoteId: confirm.id })) setConfirm(null);
        }}
      />
      <Editor
        open={Boolean(edit)}
        title={mode === "extend" ? "Extend local reservation" : "Cancel local reservation"}
        onClose={() => setEdit(null)}
        onSave={() => {
          if (
            edit &&
            dispatch(
              mode === "extend"
                ? { type: "booking", id: edit.id, status: edit.status, to, reason }
                : { type: "booking", id: edit.id, status: "Cancelled", reason },
            )
          )
            setEdit(null);
        }}
      >
        {mode === "extend" && (
          <Field label="New checkout (total reservation 5–28 nights)">
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        )}
        <Field
          label={mode === "extend" ? "Agreed extension terms / reason" : "Cancellation reason"}
        >
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Editor>
    </>
  );
}
