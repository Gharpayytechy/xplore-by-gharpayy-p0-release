// Shared layout pieces for the live operations pages. They are thin wrappers over the original
// Lovable console patterns (ops-page-heading, ops-toolbar, ops-table, ops-status, ops-empty,
// ops-dialog, ops-form-grid) so every module reads the same way. No data or business rules here.
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { ChevronsUpDown, Inbox, Loader2, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { type Row, text } from "./commercial";
import {
  type Loader,
  type LookupOption,
  propertyLabel,
  propertyLoader,
  unitLabel,
  useDebounced,
  useProperties,
} from "./lookups";
import { Choice } from "./choice";

export function LivePage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode | undefined;
  children: ReactNode;
}) {
  return (
    <section className="ops-live">
      <div className="ops-page-heading">
        <div>
          <span className="eyebrow">LIVE OPERATIONS</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {actions && <div className="ops-heading-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** A titled block inside a page, e.g. "Availability" on the inventory page. */
export function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string | undefined;
  actions?: ReactNode | undefined;
  children: ReactNode;
}) {
  return (
    <section className="ops-live-section" aria-label={title}>
      <div className="ops-section-head">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {actions && <div className="ops-heading-actions">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function Feedback({
  error,
  notice,
  onDismiss,
}: {
  error?: string | undefined;
  notice?: string | undefined;
  onDismiss?: (() => void) | undefined;
}) {
  if (!error && !notice) return null;
  return (
    <div
      className={error ? "ops-feedback error" : "ops-feedback"}
      role={error ? "alert" : "status"}
    >
      <span>{error || notice}</span>
      {onDismiss && (
        <Button variant="ghost" size="icon" aria-label="Dismiss message" onClick={onDismiss}>
          <X />
        </Button>
      )}
    </div>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="ops-toolbar">{children}</div>;
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="ops-search">
      <Search size={16} aria-hidden />
      <Input
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export function Field({
  label,
  hint,
  wide = false,
  children,
}: {
  label: string;
  hint?: ReactNode | undefined;
  wide?: boolean | undefined;
  children: ReactNode;
}) {
  return (
    <label className={wide ? "ops-field ops-field-wide" : "ops-field"}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function FormGrid({ columns = 2, children }: { columns?: 2 | 3 | 4; children: ReactNode }) {
  return (
    <div className="ops-form-grid" data-columns={columns}>
      {children}
    </div>
  );
}

export function Check({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean | undefined;
}) {
  return (
    <label className="ops-check">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

export function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="ops-table-scroll" tabIndex={0} role="region" aria-label="Records">
      <table className="ops-table">
        <thead>
          <tr>
            {headers.map((h, i) => (
              <th key={`${h}-${i}`} className={h === "" ? "ops-actions-col" : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Two-line table cell: a primary value with an optional muted detail. */
export function Cell({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <>
      <strong>{primary}</strong>
      {secondary ? <small>{secondary}</small> : null}
    </>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return (
    <td className="ops-actions-col">
      <div className="ops-row-actions">{children}</div>
    </td>
  );
}

const tones: Record<string, "success" | "warning" | "danger" | "info" | "neutral"> = {
  Published: "success",
  Approved: "success",
  Active: "success",
  Confirmed: "success",
  Issued: "success",
  Done: "success",
  Granted: "success",
  Ready: "success",
  Collection: "success",
  "Checked-in": "info",
  Shared: "info",
  Review: "warning",
  Requested: "warning",
  Pending: "warning",
  "Pending approval": "warning",
  Draft: "neutral",
  Open: "warning",
  Qualified: "info",
  Quote: "info",
  "Follow-up": "warning",
  New: "info",
  High: "danger",
  Cancelled: "danger",
  Declined: "danger",
  Void: "danger",
  Voided: "danger",
  Expired: "danger",
  Lost: "danger",
  Revoked: "danger",
  Inactive: "danger",
  Blocked: "danger",
  Refund: "warning",
  Credit: "info",
};

export function Badge({ children }: { children: string }) {
  return (
    <span className="ops-status" data-tone={tones[children] ?? "neutral"}>
      {children || "—"}
    </span>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string | undefined;
  action?: ReactNode | undefined;
}) {
  return (
    <div className="ops-empty ops-live-empty">
      <Inbox aria-hidden />
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function Loading({ label = "Loading records…" }: { label?: string }) {
  return (
    <div className="ops-empty ops-live-empty" role="status">
      <Loader2 className="animate-spin" aria-hidden />
      <p>{label}</p>
    </div>
  );
}

/** Label/value pairs, e.g. a booking summary taken from its quotation. */
export function Details({ items }: { items: Array<[string, ReactNode]> }) {
  return (
    <dl className="ops-details">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Editor dialog in the original console style. Submitting never closes it by itself. */
export function FormDialog({
  open,
  title,
  description,
  error,
  submitLabel,
  busy = false,
  disabled = false,
  wide = false,
  onClose,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  description?: string | undefined;
  error?: string | undefined;
  submitLabel?: string | undefined;
  busy?: boolean | undefined;
  disabled?: boolean | undefined;
  wide?: boolean | undefined;
  onClose: () => void;
  onSubmit?: (() => void) | undefined;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className={`ops-dialog ${wide ? "ops-dialog-wide" : ""}`}>
        <form
          className="ops-dialog-form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit?.();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {description ?? "Changes are saved to live records."}
            </DialogDescription>
          </DialogHeader>
          <div className="ops-editor-body">
            <Feedback error={error} />
            {children}
          </div>
          <div className="ops-editor-footer">
            <Button type="button" variant="outline" onClick={onClose}>
              {onSubmit ? "Cancel" : "Close"}
            </Button>
            {onSubmit && (
              <Button type="submit" disabled={busy || disabled}>
                {busy ? "Saving…" : (submitLabel ?? "Save")}
              </Button>
            )}
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Previous / next paging for 25-row server pages. Hidden when everything fits on one page. */
export function Pager({
  page,
  hasMore,
  onPage,
  disabled,
}: {
  page: number;
  hasMore: boolean;
  onPage: (page: number) => void;
  disabled?: boolean | undefined;
}) {
  if (page === 1 && !hasMore) return null;
  return (
    <div className="ops-pagination">
      <span>Page {page}</span>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || page === 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={disabled || !hasMore}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------- Readable selectors
/**
 * Server-searched selector with paging: every record stays reachable however many exist.
 * `selectedLabel` names the current value when it is not in the loaded options.
 */
export function SearchSelect({
  value,
  onChange,
  load,
  selectedLabel,
  placeholder = "Select…",
  clearLabel,
  searchPlaceholder = "Search…",
  emptyText = "No matches.",
  disabled,
  label,
}: {
  value: string;
  onChange: (value: string, option?: LookupOption) => void;
  load: Loader;
  selectedLabel?: string | undefined;
  placeholder?: string | undefined;
  /** When set, offers an option that clears the value, shown with this text. */
  clearLabel?: string | undefined;
  searchPlaceholder?: string | undefined;
  emptyText?: string | undefined;
  disabled?: boolean | undefined;
  label?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const term = useDebounced(search, 250);
  const [options, setOptions] = useState<LookupOption[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<LookupOption | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const request = useRef(0);

  const fetchPage = (next: number, append: boolean) => {
    const id = ++request.current;
    setLoading(true);
    setError("");
    loadRef
      .current(term, next)
      .then((result) => {
        if (id !== request.current) return;
        setOptions((previous) => (append ? [...previous, ...result.options] : result.options));
        setHasMore(result.hasMore);
        setPage(next);
      })
      .catch(() => id === request.current && setError("Unable to load options."))
      .finally(() => id === request.current && setLoading(false));
  };
  useEffect(() => {
    if (open) fetchPage(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, term]);

  const current =
    (chosen?.value === value ? chosen.label : "") ||
    options.find((o) => o.value === value)?.label ||
    selectedLabel ||
    (value ? "Selected record" : "");
  const pick = (option: LookupOption | null) => {
    setChosen(option);
    onChange(option?.value ?? "", option ?? undefined);
    setOpen(false);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          className="ops-search-select"
          aria-label={label}
          data-empty={!value || undefined}
          disabled={disabled}
        >
          <span>{current || placeholder}</span>
          <ChevronsUpDown aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent className="ops-search-select-menu" align="start">
        <div className="ops-search">
          <Search aria-hidden />
          <input
            autoFocus
            value={search}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <ul role="listbox">
          {clearLabel && (
            <li>
              <button type="button" role="option" aria-selected={!value} onClick={() => pick(null)}>
                <span>{clearLabel}</span>
              </button>
            </li>
          )}
          {options.map((option) => (
            <li key={option.value}>
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                onClick={() => pick(option)}
              >
                <span>{option.label}</span>
                {option.hint && <small>{option.hint}</small>}
              </button>
            </li>
          ))}
        </ul>
        {error ? (
          <p className="ops-search-select-note" role="alert">
            {error}
          </p>
        ) : loading ? (
          <p className="ops-search-select-note">
            <Loader2 className="animate-spin" aria-hidden /> Loading…
          </p>
        ) : !options.length ? (
          <p className="ops-search-select-note">{emptyText}</p>
        ) : (
          hasMore && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ops-search-select-more"
              onClick={() => fetchPage(page + 1, true)}
            >
              Load more
            </Button>
          )
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Property selector searched on the server; `state` restricts the list (e.g. Published). */
export function PropertySelect({
  properties = [],
  value,
  onChange,
  placeholder = "Select property",
  clearLabel,
  state,
  disabled,
}: {
  properties?: Row[] | undefined;
  value: string;
  onChange: (id: string) => void;
  placeholder?: string | undefined;
  clearLabel?: string | undefined;
  state?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const known = useProperties(value ? [value] : []);
  const label = propertyLabel(properties, value) || propertyLabel(known, value);
  const [load] = useState(() => propertyLoader(state));
  return (
    <SearchSelect
      value={value}
      onChange={(id) => onChange(id)}
      load={load}
      selectedLabel={label}
      placeholder={placeholder}
      clearLabel={clearLabel}
      searchPlaceholder="Search property name or ID"
      emptyText="No properties match."
      disabled={disabled}
      label="Property"
    />
  );
}

export function UnitSelect({
  units,
  properties,
  value,
  onChange,
  propertyId,
  placeholder = "Select room or bed",
  disabled,
}: {
  units: Row[];
  properties: Row[];
  value: string;
  onChange: (id: string) => void;
  propertyId?: string | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const options = units.filter(
    (u) => u["archived"] !== true && (!propertyId || text(u["propertyId"]) === propertyId),
  );
  return (
    <Choice value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {options.map((u) => (
        <option key={u._id} value={u._id}>
          {propertyId
            ? `${text(u["name"])} (${text(u["code"])})`
            : unitLabel(units, properties, u._id)}{" "}
          · {text(u["kind"])}
        </option>
      ))}
      {value && !options.some((u) => u._id === value) && (
        <option value={value}>Current unit</option>
      )}
    </Choice>
  );
}
