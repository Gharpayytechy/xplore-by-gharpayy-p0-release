import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Input } from "./input";

type PasswordInputProps = Omit<React.ComponentProps<"input">, "type">;

/**
 * Password field with an accessible show/hide toggle. Hidden by default; the toggle is a real
 * button (keyboard reachable, aria-pressed, labelled for screen readers) that never submits the
 * form, and visibility resets to hidden after a submit so a revealed value is not left on screen.
 */
export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, id, disabled, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    const generated = React.useId();
    const inputId = id ?? generated;
    const inner = React.useRef<HTMLInputElement | null>(null);
    React.useImperativeHandle(ref, () => inner.current as HTMLInputElement);
    React.useEffect(() => {
      const form = inner.current?.form;
      if (!form) return;
      const hide = () => setVisible(false);
      form.addEventListener("submit", hide);
      return () => form.removeEventListener("submit", hide);
    }, []);
    return (
      <span className="password-input">
        <Input
          {...props}
          ref={inner}
          id={inputId}
          disabled={disabled}
          type={visible ? "text" : "password"}
          // Visible text must not be offered to spellcheck or autocorrect services.
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={cn("password-input-field", className)}
        />
        <button
          type="button"
          className="password-input-toggle"
          aria-controls={inputId}
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          title={visible ? "Hide password" : "Show password"}
          disabled={disabled}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      </span>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
