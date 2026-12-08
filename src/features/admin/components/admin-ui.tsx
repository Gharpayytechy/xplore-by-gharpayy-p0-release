import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Property } from "@/features/admin/domain/workspace-schema";
import { useAdmin } from "@/features/admin/state/admin-state";
import { Inbox, Plus } from "lucide-react";
import type { ReactNode } from "react";

export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="ops-page-heading">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

export function Empty({
  title = "No local records yet",
  children,
}: {
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="ops-empty">
      <Inbox />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="ops-table-scroll" tabIndex={0} aria-label="Scrollable operations table">
      <table className="ops-table">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Status({ children }: { children: ReactNode }) {
  return <span className="ops-status">{children}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="ops-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

export function Editor({
  open,
  title,
  children,
  onClose,
  onSave,
  wide = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  onClose: () => void;
  onSave: () => void;
  wide?: boolean;
}) {
  const { error } = useAdmin();
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className={`ops-dialog ${wide ? "ops-dialog-wide" : ""}`}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Training workspace — local only. Use synthetic aliases and records; never paste real
            personal details.
          </DialogDescription>
        </DialogHeader>
        <div className="ops-editor-body">
          {error && (
            <p className="ops-feedback error" role="alert">
              {error}
            </p>
          )}
          {children}
        </div>
        <div className="ops-editor-footer">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSave}>Save local record</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function Confirm({
  open,
  onClose,
  title,
  description,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  onConfirm: () => void;
}) {
  const { error } = useAdmin();
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="ops-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && (
          <p className="ops-feedback error" role="alert">
            {error}
          </p>
        )}
        <div className="ops-editor-footer">
          <Button variant="outline" onClick={onClose}>
            Keep record
          </Button>
          <Button variant="destructive" onClick={onConfirm}>
            Confirm local action
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PropertySelect({
  value,
  onChange,
  allowEmpty = true,
}: {
  value: string;
  onChange: (id: string) => void;
  allowEmpty?: boolean;
}) {
  const { w } = useAdmin();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {allowEmpty && <option value="">Unknown / select property</option>}
      {w.properties
        .filter((p) => !p.archived)
        .map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
    </select>
  );
}

export function OperatorSelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { w } = useAdmin();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Unassigned</option>
      {w.settings.team.map((t) => (
        <option key={t}>{t}</option>
      ))}
    </select>
  );
}

export function Money({ value }: { value: number | null }) {
  return (
    <>
      {value === null
        ? "Unknown"
        : new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            maximumFractionDigits: 2,
          }).format(value)}
    </>
  );
}

export function ActionIcon({
  title,
  children,
  onClick,
  disabled = false,
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </Button>
  );
}

export function CreateButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button onClick={onClick}>
      <Plus />
      {label}
    </Button>
  );
}

export function PropertyPreview({
  property: p,
  onClose,
}: {
  property: Property | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={Boolean(p)}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="ops-dialog ops-dialog-wide">
        <DialogHeader>
          <DialogTitle>Customer preview — local draft only</DialogTitle>
          <DialogDescription>
            This is not a published customer listing and changes no customer catalogue data.
          </DialogDescription>
        </DialogHeader>
        {p && (
          <div className="ops-editor-body">
            <h2>{p.name}</h2>
            <p>
              {p.locality} · {p.zone}
            </p>
            <div className="ops-photo-grid">
              {p.photos.map((photo) => (
                <img key={photo.id} src={photo.data} alt={photo.alt} />
              ))}
            </div>
            {!p.photos.length && <Empty title="Own property photos not supplied" />}
            <dl>
              {[
                ["Rooms", p.rooms.join(" / ")],
                ["Amenities", p.amenities],
                ["House rules", p.rules],
                ["Check-in / out", p.policy],
                ["Deposit", p.depositTerms],
                ["Cancellation", p.cancellation],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v || "Confirm with Gharpayy"}</dd>
                </div>
              ))}
            </dl>
            <p>Exact xplore quote: Confirm with Gharpayy</p>
            <p>
              Published monthly PG tier: {p.pgTier || "Unknown"} · <Money value={p.pgMin} /> –{" "}
              <Money value={p.pgMax} />
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
