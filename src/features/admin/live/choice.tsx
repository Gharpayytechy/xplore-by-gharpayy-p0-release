// Accessible custom dropdown for the operations console, built on the Radix Select primitive
// (keyboard navigation, typeahead, focus management and ARIA listbox semantics). It is a drop-in
// replacement for a native <select>: it reads <option> children and reports changes as
// `{ target: { value } }`, so existing handlers keep working unchanged.
import {
  Children,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
  useId,
} from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Radix reserves "" for "no value", so empty option values travel under this sentinel. */
const EMPTY = "__ops_empty__";

export interface ChoiceOption {
  value: string;
  label: ReactNode;
  text: string;
  disabled?: boolean | undefined;
}

const textOf = (node: ReactNode): string =>
  Children.toArray(node)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
    )
    .join("");

/** Flattens <option> children (through fragments, arrays and conditionals) into options. */
function optionsOf(children: ReactNode): ChoiceOption[] {
  const out: ChoiceOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const element = child as ReactElement<{
      value?: string | number;
      children?: ReactNode;
      disabled?: boolean;
    }>;
    if (element.type === Fragment) return void out.push(...optionsOf(element.props.children));
    if (element.type !== "option") return;
    const text = textOf(element.props.children);
    out.push({
      value: element.props.value !== undefined ? String(element.props.value) : text,
      label: element.props.children,
      text,
      disabled: element.props.disabled,
    });
  });
  return out;
}

export function Choice({
  value,
  onChange,
  children,
  options: given,
  placeholder,
  disabled,
  required,
  name,
  id,
  className,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: {
  value: string;
  onChange?: ((event: { target: { value: string } }) => void) | undefined;
  children?: ReactNode;
  options?: ChoiceOption[] | undefined;
  placeholder?: string | undefined;
  disabled?: boolean | undefined;
  required?: boolean | undefined;
  name?: string | undefined;
  id?: string | undefined;
  className?: string | undefined;
  "aria-label"?: string | undefined;
  "aria-invalid"?: boolean | undefined;
}) {
  const generated = useId();
  const options = given ?? optionsOf(children);
  const encode = (v: string) => (v === "" ? EMPTY : v);
  const selected = options.find((o) => o.value === value);
  return (
    <SelectPrimitive.Root
      value={selected ? encode(value) : ""}
      onValueChange={(next) => onChange?.({ target: { value: next === EMPTY ? "" : next } })}
      disabled={disabled}
      required={required}
      name={name}
    >
      <SelectPrimitive.Trigger
        id={id ?? generated}
        className={cn("ops-choice", className)}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
      >
        <SelectPrimitive.Value placeholder={placeholder ?? "Select…"}>
          {selected?.label}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon asChild>
          <ChevronDown aria-hidden />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          className="ops-choice-menu"
          position="popper"
          sideOffset={4}
          collisionPadding={8}
        >
          <SelectPrimitive.Viewport className="ops-choice-viewport">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value || EMPTY}
                value={encode(option.value)}
                disabled={option.disabled}
                textValue={option.text}
                className="ops-choice-item"
              >
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                <SelectPrimitive.ItemIndicator className="ops-choice-check">
                  <Check aria-hidden />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
