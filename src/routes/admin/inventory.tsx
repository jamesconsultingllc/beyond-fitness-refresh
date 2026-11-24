import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AdminApiError, fetchInventory, saveStock } from "@/lib/admin-api";
import type { InventoryRow, StockStatus } from "@/lib/admin-inventory-core";
import { formatMoney } from "@/lib/checkout";
import { inventoryConfig } from "@/lib/site";

export const Route = createFileRoute("/admin/inventory")({
  component: InventoryPage,
});

const QUERY_KEY = ["admin", "inventory"] as const;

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
      <div className="rounded-xl border border-border p-8 text-center">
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

  const groups = new Map<string, InventoryRow[]>();
  for (const row of data.rows)
    groups.set(row.productId, [...(groups.get(row.productId) ?? []), row]);

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-4xl font-bold uppercase">Inventory</h1>
        <p className="text-sm text-muted-foreground">
          Low stock alert at {inventoryConfig.lowStockThreshold} or fewer. Sales are deducted
          automatically.
        </p>
      </div>
      {groups.size === 0 ? (
        <p className="mt-8 text-muted-foreground">
          No shop products yet. Products with metadata <code>shop</code> = <code>true</code> in
          Stripe appear here.
        </p>
      ) : (
        <div className="mt-6 space-y-6">
          {[...groups.values()].map((rows) => (
            <section key={rows[0]!.productId} className="rounded-xl border border-border bg-card">
              <h2 className="border-b border-border px-5 py-3 text-xl font-bold uppercase">
                {rows[0]!.productName}
              </h2>
              <ul className="divide-y divide-border">
                {rows.map((row) => (
                  <li key={row.priceId}>
                    <StockRow row={row} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

const STATUS: Record<StockStatus, { label: string; className: string }> = {
  available: { label: "Available", className: "bg-emerald-100 text-emerald-900" },
  low: { label: "Low", className: "bg-amber-100 text-amber-900" },
  sold_out: { label: "Sold out", className: "bg-red-100 text-red-900" },
  untracked: { label: "Not tracked", className: "bg-muted text-muted-foreground" },
};

function StockRow({ row }: { row: InventoryRow }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [value, setValue] = useState(row.inStock === null ? "" : String(row.inStock));
  const label = row.variant ? `${row.productName}, ${row.variant}` : row.productName;

  const mutation = useMutation({
    mutationFn: saveStock,
    onSuccess: ({ row: saved }) => {
      queryClient.setQueryData<{ user: string; rows: InventoryRow[] }>(
        QUERY_KEY,
        (old) =>
          old && { ...old, rows: old.rows.map((r) => (r.priceId === saved.priceId ? saved : r)) },
      );
      setValue(saved.inStock === null ? "" : String(saved.inStock));
      toast.success(
        saved.inStock === null
          ? `${label}: no longer tracked (unlimited)`
          : `${label}: ${saved.inStock} in stock`,
      );
    },
    onError: (err) => toast.error(err.message),
  });

  const trimmed = value.trim();
  const parsed = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
  const invalid = trimmed !== "" && parsed === null;
  const changed = parsed !== null && parsed !== row.inStock;
  const status = STATUS[row.status];

  return (
    <form
      className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) mutation.mutate({ priceId: row.priceId, inStock: parsed });
      }}
    >
      <div className="min-w-28 flex-1">
        <p className="font-semibold">{row.variant ?? "One size"}</p>
        <p className="text-sm text-muted-foreground">{formatMoney(row.price)}</p>
      </div>
      <span
        className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${status.className}`}
      >
        {status.label}
      </span>
      <div className="flex items-center gap-2">
        <label htmlFor={inputId} className="text-sm font-semibold">
          In stock
        </label>
        <input
          id={inputId}
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="∞"
          aria-invalid={invalid}
          aria-label={`In stock, ${label}`}
          className="h-10 w-20 rounded-md border border-border bg-background px-2 text-right font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive"
        />
        <button
          type="submit"
          disabled={!changed || mutation.isPending}
          className="btn-copper !px-4 !py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
        >
          {mutation.isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            "Save"
          )}
        </button>
        {row.inStock !== null && (
          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate({ priceId: row.priceId, inStock: null })}
            className="text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Stop tracking
          </button>
        )}
      </div>
      {row.total !== null && row.inStock !== null && (
        <p className="w-full text-xs text-muted-foreground">
          {row.inStock} of {row.total} left
          {!row.active && " · hidden from checkout until restocked"}
        </p>
      )}
    </form>
  );
}
