/** Small form pieces shared by the admin product pages. */
import { cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";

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
      <label htmlFor={htmlFor} className="text-sm font-semibold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="mt-1.5">{control}</div>
      {error && (
        <p id={errorId} className="mt-1.5 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * A chip button. With `checked` it's an on/off toggle (aria-pressed); without, a plain action
 * (give it a `label` when the visible text needs context, e.g. "Add size M").
 */
export function Choice({
  checked,
  onClick,
  label,
  children,
}: {
  checked?: boolean | undefined;
  onClick: () => void;
  label?: string | undefined;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "min-h-11 rounded-md border px-3 text-sm font-semibold transition-colors",
        checked
          ? "border-copper bg-copper/15 text-copper"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
