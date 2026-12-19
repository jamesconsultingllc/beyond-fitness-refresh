/** Shared pieces of the admin Inventory pages: loading, stock fields, status badges, save bar. */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminApiError, fetchInventory, saveStock } from "../../lib/admin-api";
import type { InventoryRow, StockStatus } from "../../lib/admin-inventory-core";
import { formatStock, parseStockInput, pendingChanges } from "../../lib/admin-inventory-view";
import { cn } from "@bpf/shared/utils";

export const INVENTORY_QUERY_KEY = ["admin", "inventory"] as const;
type InventoryData = { user: string; rows: InventoryRow[] };

export function useInventory() {
  return useQuery({
    queryKey: INVENTORY_QUERY_KEY,
    queryFn: fetchInventory,
    retry: (count, err) => !(err instanceof AdminApiError && err.status < 500) && count < 1,
  });
}

/** Loading and error states shared by the Inventory pages; renders children once loaded. */
export function InventoryGate({ children }: { children: (rows: InventoryRow[]) => ReactNode }) {
  const { data, isPending, error, refetch } = useInventory();
  if (isPending) {
    return (
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Loading inventory…
      </div>
    );
  }
  if (error) {
    const auth = error instanceof AdminApiError && (error.status === 401 || error.status === 403);
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center">
        <p className="text-lg">{auth ? "You're not signed in to the admin." : error.message}</p>
        <button
          type="button"
          onClick={() => (auth ? window.location.reload() : refetch())}
          className="btn-copper mt-4"
        >
          {auth ? "Sign in" : "Try again"}
        </button>
      </div>
    );
  }
  return <>{children(data.rows)}</>;
}

/** Edited "In stock" fields for a set of rows, and saving them to Stripe one by one. */
export function useStockEditor(rows: InventoryRow[]) {
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const { updates, invalid } = useMemo(() => pendingChanges(rows, drafts), [rows, drafts]);
  const dirty = updates.length > 0 || invalid.length > 0;

  // Warn before leaving with unsaved stock edits.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const setDraft = (priceId: string, value: string) =>
    setDrafts((d) => ({ ...d, [priceId]: value }));
  const setMany = (priceIds: string[], value: string) =>
    setDrafts((d) => ({ ...d, ...Object.fromEntries(priceIds.map((id) => [id, value])) }));

  async function saveAll() {
    if (saving || !updates.length) return;
    if (invalid.length) {
      toast.error("Fix the highlighted counts first: whole numbers, or empty for unlimited.");
      return;
    }
    setSaving(true);
    let saved = 0;
    const failures: string[] = [];
    // One at a time: each is a separate, validated Stripe update.
    for (const update of updates) {
      try {
        const { row } = await saveStock(update);
        saved += 1;
        queryClient.setQueryData<InventoryData>(
          INVENTORY_QUERY_KEY,
          (old) =>
            old && { ...old, rows: old.rows.map((r) => (r.priceId === row.priceId ? row : r)) },
        );
        setDrafts(({ [update.priceId]: _, ...rest }) => rest);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : "Save failed");
      }
    }
    setSaving(false);
    if (saved) toast.success(`Saved ${saved} ${saved === 1 ? "change" : "changes"}`);
    if (failures.length) {
      toast.error(
        `${failures.length} ${failures.length === 1 ? "change" : "changes"} didn't save. ${failures[0]}`,
      );
    }
  }

  return {
    drafts,
    setDraft,
    setMany,
    discard: () => setDrafts({}),
    updates,
    invalid,
    dirty,
    saving,
    saveAll,
  };
}

export type StockEditor = ReturnType<typeof useStockEditor>;

export function isEdited(row: InventoryRow, drafts: Record<string, string>) {
  const d = drafts[row.priceId];
  return d !== undefined && parseStockInput(d) !== row.inStock;
}

export function StockInput({
  row,
  editor,
  label,
}: {
  row: InventoryRow;
  editor: StockEditor;
  label: string;
}) {
  const value = editor.drafts[row.priceId] ?? formatStock(row.inStock);
  const invalid = parseStockInput(value) === undefined;
  return (
    <input
      inputMode="numeric"
      value={value}
      onChange={(e) => editor.setDraft(row.priceId, e.target.value)}
      placeholder="∞"
      aria-label={label}
      aria-invalid={invalid}
      className={cn(
        "h-10 w-20 rounded-md border bg-background px-2 text-right font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        invalid
          ? "border-destructive"
          : isEdited(row, editor.drafts)
            ? "border-copper"
            : "border-border",
      )}
    />
  );
}

export const STATUS_STYLE: Record<StockStatus, { label: string; className: string }> = {
  available: { label: "Available", className: "bg-emerald-400/15 text-emerald-300" },
  low: { label: "Low", className: "bg-amber-400/15 text-amber-300" },
  sold_out: { label: "Sold out", className: "bg-destructive/15 text-destructive" },
  untracked: { label: "Not tracked", className: "bg-muted text-muted-foreground" },
};

export function StatusBadge({ status }: { status: StockStatus }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold uppercase", s.className)}>
      {s.label}
    </span>
  );
}

export function RowStatus({ row, editor }: { row: InventoryRow; editor: StockEditor }) {
  const draft = editor.drafts[row.priceId];
  if (draft !== undefined && parseStockInput(draft) === undefined) {
    return <span className="text-sm text-destructive">Whole number or empty</span>;
  }
  if (isEdited(row, editor.drafts)) {
    return (
      <span className="rounded-full border border-copper/60 bg-copper/10 px-2.5 py-0.5 text-xs font-bold text-copper">
        Edited · was {row.inStock === null ? "∞" : row.inStock}
      </span>
    );
  }
  return <StatusBadge status={row.status} />;
}

export function Tile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: StockStatus | undefined;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-display text-3xl font-bold tabular-nums",
          tone === "sold_out"
            ? "text-destructive"
            : tone === "low"
              ? "text-amber-300"
              : "text-copper",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Sticky "N unsaved changes · Discard · Save" bar; render inside the page's <form>. */
export function SaveBar({ editor }: { editor: StockEditor }) {
  if (!editor.dirty) return null;
  const n = editor.updates.length;
  return (
    <div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-copper/50 bg-card px-4 py-3 shadow-lg">
      <p className="text-sm" aria-live="polite">
        {editor.invalid.length > 0 ? (
          <span className="text-destructive">
            {editor.invalid.length} {editor.invalid.length === 1 ? "count needs" : "counts need"}{" "}
            fixing
          </span>
        ) : (
          <>
            {n} unsaved {n === 1 ? "change" : "changes"}
          </>
        )}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={editor.discard}
          disabled={editor.saving}
          className="btn-outline !px-4 !py-2 text-sm"
        >
          Discard
        </button>
        <button
          type="submit"
          disabled={editor.saving}
          className="btn-copper !px-4 !py-2 text-sm disabled:opacity-60"
        >
          {editor.saving ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Saving…
            </>
          ) : (
            `Save ${n || ""} ${n === 1 ? "change" : "changes"}`
          )}
        </button>
      </div>
    </div>
  );
}

export function ColorDot({ hex, className }: { hex: string | null; className?: string }) {
  if (!hex) return null;
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block size-3.5 rounded-full border border-foreground/40", className)}
      style={{ backgroundColor: hex }}
    />
  );
}
