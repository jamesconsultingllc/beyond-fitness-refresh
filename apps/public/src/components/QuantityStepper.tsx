import { Minus, Plus } from "lucide-react";
import { MAX_QTY_PER_LINE } from "@bpf/shared/site";
import { cn } from "@bpf/shared/utils";

type Props = {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  /** Names what is being counted, e.g. "BPF Training Tee, size M". */
  label: string;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
};

export function QuantityStepper({
  id,
  value,
  onChange,
  label,
  min = 1,
  max = MAX_QTY_PER_LINE,
  disabled,
  className,
}: Props) {
  const set = (n: number) => onChange(Math.max(min, Math.min(max, n)));
  const btn =
    "inline-flex size-10 items-center justify-center text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div
      role="group"
      aria-label={`Quantity for ${label}`}
      className={cn("inline-flex items-center rounded-md border border-border", className)}
    >
      <button
        type="button"
        className={cn(btn, "rounded-l-md")}
        onClick={() => set(value - 1)}
        disabled={disabled || value <= min}
        aria-label="Decrease quantity"
      >
        <Minus className="size-4" aria-hidden="true" />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        aria-label={id ? undefined : "Quantity"}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n) && e.target.value !== "") set(n);
        }}
        className="h-10 w-12 border-x border-border bg-transparent text-center font-semibold [appearance:textfield] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        className={cn(btn, "rounded-r-md")}
        onClick={() => set(value + 1)}
        disabled={disabled || value >= max}
        aria-label="Increase quantity"
      >
        <Plus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
