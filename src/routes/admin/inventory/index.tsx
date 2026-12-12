import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { ChevronRight, Plus, Search, Upload } from "lucide-react";
import { ProductImage } from "@/components/ProductImage";
import { Choice } from "@/components/admin/form";
import { RadioGroup } from "@/components/ui/radio-group";
import { ColorDot, InventoryGate, STATUS_STYLE, Tile } from "@/components/admin/stock-editing";
import type { InventoryRow } from "@/lib/admin-inventory-core";
import {
  defaultFilter,
  filterGroups,
  groupInventory,
  groupStatusText,
  summarize,
  type InventoryFilter,
  type InventoryGroup,
} from "@/lib/admin-inventory-view";
import { formatMoney } from "@/lib/checkout";
import { inventoryConfig } from "@/lib/site";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/inventory/")({
  head: () => ({
    meta: [
      { title: "Inventory | Beyond Physical Fitness" },
      { name: "description", content: "View Beyond Physical Fitness product inventory." },
      { property: "og:title", content: "Inventory | Beyond Physical Fitness" },
      { property: "og:description", content: "View Beyond Physical Fitness product inventory." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: () => <InventoryGate>{(rows) => <InventoryList rows={rows} />}</InventoryGate>,
});

type Counts = { attention: number; all: number; sold_out: number; untracked: number };
const FILTERS: { id: InventoryFilter; label: string }[] = [
  { id: "attention", label: "Needs attention" },
  { id: "all", label: "All" },
  { id: "sold_out", label: "Sold out" },
  { id: "untracked", label: "Not tracked" },
];

function InventoryList({ rows }: { rows: InventoryRow[] }) {
  const searchId = useId();
  const groups = useMemo(() => groupInventory(rows), [rows]);
  const sizes = useMemo(() => summarize(rows), [rows]);
  const [filter, setFilter] = useState<InventoryFilter>(() => defaultFilter(rows));
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterGroups(groups, { filter, query }), [groups, filter, query]);
  const counts: Counts = {
    attention: groups.filter((g) => g.low + g.soldOut > 0).length,
    all: groups.length,
    sold_out: groups.filter((g) => g.soldOut > 0).length,
    untracked: groups.filter((g) => g.untracked > 0).length,
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-4xl font-bold uppercase">Inventory</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/inventory/import" className="btn-outline !px-4 !py-2 text-sm">
            <Upload className="size-4" aria-hidden="true" /> Import from Shopify
          </Link>
          <Link to="/admin/inventory/new" className="btn-copper !px-4 !py-2 text-sm">
            <Plus className="size-4" aria-hidden="true" /> New product
          </Link>
        </div>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Sales are deducted automatically. Low at {inventoryConfig.lowStockThreshold} or fewer.
      </p>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile label="Products" value={groups.length} />
        <Tile label="Sizes low" value={sizes.low} tone={sizes.low ? "low" : undefined} />
        <Tile
          label="Sizes sold out"
          value={sizes.sold_out}
          tone={sizes.sold_out ? "sold_out" : undefined}
        />
        <Tile label="Not tracked" value={sizes.untracked} />
      </dl>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <label htmlFor={searchId} className="sr-only">
            Search products, colors or sizes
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
            placeholder="Search products, colors or sizes"
            className="h-11 w-full rounded-md border border-border bg-background pl-9 pr-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <RadioGroup
          aria-label="Show"
          value={filter}
          onValueChange={(value) => {
            const option = FILTERS.find((f) => f.id === value);
            if (option) setFilter(option.id);
          }}
          className="flex flex-wrap gap-2"
        >
          {FILTERS.map((f) => (
            <Choice key={f.id} value={f.id}>
              {f.label} <span className="ml-1 tabular-nums opacity-80">{counts[f.id]}</span>
            </Choice>
          ))}
        </RadioGroup>
      </div>

      {visible.length === 0 ? (
        <p className="mt-4 rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
          {rows.length === 0
            ? "No shop products yet. Products with metadata shop = true in Stripe appear here."
            : query
              ? "Nothing matches that search."
              : filter === "attention"
                ? "Nothing is low or sold out."
                : "Nothing in this list."}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {visible.map((g) => (
            <li key={g.key}>
              <GroupRow group={g} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GroupRow({ group: g }: { group: InventoryGroup }) {
  const prices = g.rows.map((r) => r.price);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const tone = g.soldOut
    ? "sold_out"
    : g.low
      ? "low"
      : g.untracked === g.rows.length
        ? "untracked"
        : "available";
  return (
    <Link
      to="/admin/inventory/$key"
      params={{ key: g.key }}
      className="flex items-center gap-4 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
    >
      <ProductImage src={g.image ?? undefined} alt="" className="size-14 shrink-0 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold">
          <span className="truncate">{g.name}</span>
          {!g.visible && (
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-xs font-bold uppercase text-muted-foreground">
              Hidden
            </span>
          )}
        </p>
        <p className="text-sm text-muted-foreground">
          {min === max ? formatMoney(min) : `${formatMoney(min)}–${formatMoney(max)}`}
          {g.colors.length > 1 && ` · ${g.colors.length} colors`}
        </p>
        <div className="mt-1.5 space-y-1">
          {g.colors.map((c) => (
            <p key={c.productId} className="flex flex-wrap items-center gap-x-2 text-sm">
              {(c.color || c.colorHex) && (
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <ColorDot hex={c.colorHex} />
                  {c.color}
                </span>
              )}
              {c.rows.map((r) => (
                <span
                  key={r.priceId}
                  className={cn(
                    "tabular-nums",
                    r.status === "sold_out" && "text-destructive",
                    r.status === "low" && "text-amber-300",
                    r.status === "untracked" && "text-muted-foreground",
                  )}
                >
                  {r.variant ? `${r.variant} ` : ""}
                  {r.inStock === null ? "∞" : r.inStock}
                </span>
              ))}
            </p>
          ))}
        </div>
      </div>
      <span
        className={cn(
          "hidden shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold uppercase sm:inline",
          STATUS_STYLE[tone].className,
        )}
      >
        {groupStatusText(g)}
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}
