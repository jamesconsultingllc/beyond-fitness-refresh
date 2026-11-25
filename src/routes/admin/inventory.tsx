import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { AdminApiError, fetchInventory, saveStock } from "@/lib/admin-api";
import type { InventoryRow, StockStatus } from "@/lib/admin-inventory-core";
import {
  defaultFilter,
  filterRows,
  formatStock,
  parseStockInput,
  pendingChanges,
  summarize,
  type InventoryFilter,
} from "@/lib/admin-inventory-view";
import { formatMoney } from "@/lib/checkout";
import { inventoryConfig } from "@/lib/site";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/inventory")({
  component: InventoryPage,
});

const QUERY_KEY = ["admin", "inventory"] as const;
type InventoryData = { user: string; rows: InventoryRow[] };

function InventoryPage() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchInventory,
    retry: (count, err) => !(err instanceof AdminApiError && err.status < 500) && count < 1,
  });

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
  return <InventoryTable rows={data.rows} />;
}

const FILTERS: {
  id: InventoryFilter;
  label: string;
  count: (s: ReturnType<typeof summarize>) => number;
}[] = [
  { id: "attention", label: "Needs attention", count: (s) => s.attention },
  { id: "all", label: "All", count: (s) => s.items },
  { id: "sold_out", label: "Sold out", count: (s) => s.sold_out },
  { id: "untracked", label: "Not tracked", count: (s) => s.untracked },
];

function InventoryTable({ rows }: { rows: InventoryRow[] }) {
  const queryClient = useQueryClient();
  const searchId = useId();
  const [filter, setFilter] = useState<InventoryFilter>(() => defaultFilter(rows));
  const [query, setQuery] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const summary = useMemo(() => summarize(rows), [rows]);
  const visible = useMemo(() => filterRows(rows, { filter, query }), [rows, filter, query]);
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
          QUERY_KEY,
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

  return (
    <div className="pb-24">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-4xl font-bold uppercase">Inventory</h1>
        <p className="text-sm text-muted-foreground">
          Sales are deducted automatically. Low at {inventoryConfig.lowStockThreshold} or fewer.
        </p>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Items" value={summary.items} />
        <Tile label="Low stock" value={summary.low} tone={summary.low ? "low" : undefined} />
        <Tile
          label="Sold out"
          value={summary.sold_out}
          tone={summary.sold_out ? "sold_out" : undefined}
        />
        <Tile label="Not tracked" value={summary.untracked} />
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <label htmlFor={searchId} className="sr-only">
            Search items or sizes
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search items or sizes"
            className="h-11 w-full rounded-md border border-border bg-background pl-9 pr-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <div role="radiogroup" aria-label="Show" className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "min-h-11 rounded-md border px-3 text-sm font-semibold transition-colors",
                filter === f.id
                  ? "border-copper bg-copper/15 text-copper"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label} <span className="ml-1 tabular-nums opacity-80">{f.count(summary)}</span>
            </button>
          ))}
        </div>
      </div>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void saveAll();
        }}
      >
        {visible.length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
            {rows.length === 0
              ? "No shop products yet. Products with metadata shop = true in Stripe appear here."
              : query
                ? "Nothing matches that search."
                : filter === "attention"
                  ? "Nothing is low or sold out."
                  : "Nothing in this list."}
          </p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {/* Desktop: table */}
            <table className="hidden w-full table-fixed text-left md:table">
              <thead className="bg-muted/50 text-sm text-muted-foreground">
                <tr>
                  <th className="w-[38%] px-4 py-2.5 font-semibold">Item</th>
                  <th className="w-[12%] px-2 py-2.5 font-semibold">Size</th>
                  <th className="w-[13%] px-2 py-2.5 font-semibold">Price</th>
                  <th className="w-[15%] px-2 py-2.5 font-semibold">In stock</th>
                  <th className="w-[22%] px-2 py-2.5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map((row) => (
                  <tr key={row.priceId} className={cn(drafted(row, drafts) && "bg-copper/5")}>
                    <td className="truncate px-4 py-2.5 font-semibold">{row.productName}</td>
                    <td className="px-2 py-2.5">{row.variant ?? <Dash />}</td>
                    <td className="px-2 py-2.5 text-muted-foreground">{formatMoney(row.price)}</td>
                    <td className="px-2 py-2">
                      <StockInput row={row} drafts={drafts} onChange={setDraft} />
                    </td>
                    <td className="px-2 py-2.5">
                      <RowStatus row={row} drafts={drafts} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Phone: compact rows */}
            <ul className="divide-y divide-border md:hidden">
              {visible.map((row) => (
                <li
                  key={row.priceId}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3",
                    drafted(row, drafts) && "bg-copper/5",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {row.productName}
                      {row.variant && (
                        <span className="text-muted-foreground"> · {row.variant}</span>
                      )}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      {formatMoney(row.price)}
                      <RowStatus row={row} drafts={drafts} />
                    </div>
                  </div>
                  <StockInput row={row} drafts={drafts} onChange={setDraft} />
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-3 text-sm text-muted-foreground">
          Leave In stock empty for unlimited (not tracked). Setting 0 marks it sold out; any number
          above 0 makes it available again.
        </p>

        {dirty && (
          <div className="sticky bottom-4 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-copper/50 bg-card px-4 py-3 shadow-lg">
            <p className="text-sm" aria-live="polite">
              {invalid.length > 0 ? (
                <span className="text-destructive">
                  {invalid.length} {invalid.length === 1 ? "count needs" : "counts need"} fixing
                </span>
              ) : (
                <>
                  {updates.length} unsaved {updates.length === 1 ? "change" : "changes"}
                </>
              )}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDrafts({})}
                disabled={saving}
                className="btn-outline !px-4 !py-2 text-sm"
              >
                Discard
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-copper !px-4 !py-2 text-sm disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Saving…
                  </>
                ) : (
                  `Save ${updates.length || ""} ${updates.length === 1 ? "change" : "changes"}`
                )}
              </button>
            </div>
          </div>
        )}
      </form>
    </div>
  );
}

function drafted(row: InventoryRow, drafts: Record<string, string>) {
  const d = drafts[row.priceId];
  return d !== undefined && parseStockInput(d) !== row.inStock;
}

function Dash() {
  return (
    <span className="text-muted-foreground" aria-label="One size">
      —
    </span>
  );
}

function Tile({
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

function StockInput({
  row,
  drafts,
  onChange,
}: {
  row: InventoryRow;
  drafts: Record<string, string>;
  onChange: (priceId: string, value: string) => void;
}) {
  const value = drafts[row.priceId] ?? formatStock(row.inStock);
  const invalid = parseStockInput(value) === undefined;
  const label = `In stock, ${row.productName}${row.variant ? `, size ${row.variant}` : ""}`;
  return (
    <input
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(row.priceId, e.target.value)}
      placeholder="∞"
      aria-label={label}
      aria-invalid={invalid}
      className={cn(
        "h-10 w-20 rounded-md border bg-background px-2 text-right font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        invalid ? "border-destructive" : drafted(row, drafts) ? "border-copper" : "border-border",
      )}
    />
  );
}

const STATUS: Record<StockStatus, { label: string; className: string }> = {
  available: { label: "Available", className: "bg-emerald-400/15 text-emerald-300" },
  low: { label: "Low", className: "bg-amber-400/15 text-amber-300" },
  sold_out: { label: "Sold out", className: "bg-destructive/15 text-destructive" },
  untracked: { label: "Not tracked", className: "bg-muted text-muted-foreground" },
};

function RowStatus({ row, drafts }: { row: InventoryRow; drafts: Record<string, string> }) {
  const draft = drafts[row.priceId];
  if (draft !== undefined && parseStockInput(draft) === undefined) {
    return <span className="text-sm text-destructive">Whole number or empty</span>;
  }
  if (drafted(row, drafts)) {
    return (
      <span className="rounded-full border border-copper/60 bg-copper/10 px-2.5 py-0.5 text-xs font-bold text-copper">
        Edited · was {row.inStock === null ? "∞" : row.inStock}
      </span>
    );
  }
  const s = STATUS[row.status];
  return (
    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold uppercase", s.className)}>
      {s.label}
    </span>
  );
}
