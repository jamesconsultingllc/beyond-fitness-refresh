/** Small form pieces shared by the admin product pages. */
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { RadioGroupItem } from "@/components/ui/radio-group";

export const fieldClass =
  "h-11 w-full rounded-md border border-border bg-background px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor?: string | undefined;
  hint?: string | undefined;
  error?: string | null | undefined;
  children: ReactNode;
}) {
  const hintId = htmlFor && hint ? `${htmlFor}-hint` : undefined;
  const errorId = htmlFor && error ? `${htmlFor}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
  // Link the hint and error to the input so screen readers read them with it.
  const control =
    describedBy && isValidElement(children)
      ? cloneElement(children as ReactElement<{ "aria-describedby"?: string }>, {
          "aria-describedby": describedBy,
        })
      : children;
  return (
    <div>
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm font-semibold">
          {label}
        </label>
      ) : (
        <p className="text-sm font-semibold">{label}</p>
      )}
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="mt-1.5">{control}</div>
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function Choice(
  props: {
    children: ReactNode;
  } & ({ value: string } | { checked?: boolean; label?: string; onClick: () => void }),
) {
  const className =
    "min-h-11 rounded-md border px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-copper data-[state=checked]:bg-copper/15 data-[state=checked]:text-copper data-[state=unchecked]:border-border data-[state=unchecked]:text-muted-foreground hover:text-foreground";
  if ("value" in props) {
    return (
      <RadioGroupItem value={props.value} asChild>
        <button type="button" className={className}>
          {props.children}
        </button>
      </RadioGroupItem>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={props.checked}
      aria-label={props.label}
      data-state={props.checked ? "checked" : "unchecked"}
      onClick={props.onClick}
      className={className}
    >
      {props.children}
    </button>
  );
}
