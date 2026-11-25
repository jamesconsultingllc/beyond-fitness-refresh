/** Product-editing controls on an item's admin page (milestone 3): each saves one action. */
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field, fieldClass } from "@/components/admin/form";
import { INVENTORY_QUERY_KEY } from "@/components/admin/stock-editing";
import { catalogAction, centsToInput, parseDollars } from "@/lib/admin-api";
import type { CatalogAction } from "@/lib/admin-catalog-core";
import type { InventoryRow } from "@/lib/admin-inventory-core";
import type { ColorStock, InventoryGroup } from "@/lib/admin-inventory-view";
import { parseStockInput } from "@/lib/admin-inventory-view";
import { formatMoney } from "@/lib/checkout";
import { cn } from "@/lib/utils";

/** Runs one catalog action, then reloads the inventory. */
export function useCatalogAction() {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);
  async function run(action: CatalogAction, success: string): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    try {
      await catalogAction(action);
      await queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "That didn't save. Try again.");
      return false;
    } finally {
      setPending(false);
    }
  }
  return { run, pending };
}

/** Enter in a field runs its own save instead of submitting the page's stock form. */
const onEnter = (fn: () => void) => (e: KeyboardEvent) => {
  if (e.key === "Enter") {
    e.preventDefault();
    fn();
  }
};

/** Name, description and shop visibility for the whole item (every color). */
export function ItemDetails({ group }: { group: InventoryGroup }) {
  const ids = { name: useId(), description: useId() };
  const { run, pending } = useCatalogAction();
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description);
  const [visible, setVisible] = useState(group.visible);
  useEffect(() => {
    setName(group.name);
    setDescription(group.description);
    setVisible(group.visible);
  }, [group.name, group.description, group.visible]);

  const changed =
    name.trim() !== group.name ||
    description.trim() !== group.description ||
    visible !== group.visible;
  const save = () => {
    if (!name.trim()) {
      toast.error("Enter a name");
      return;
    }
    void run(
      {
        action: "updateItem",
        key: group.key,
        name: name.trim(),
        description: description.trim(),
        visible,
      },
      visible === group.visible
        ? "Details saved"
        : visible
          ? "Now showing in the shop"
          : "Hidden from the shop",
    );
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-bold uppercase">Details</h2>
        {!group.visible && (
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-bold uppercase text-muted-foreground">
            Hidden from shop
          </span>
        )}
      </div>
      {group.colors.length > 1 && (
        <p className="text-sm text-muted-foreground">
          Applies to all {group.colors.length} colors.
        </p>
      )}
      <div className="mt-4 grid gap-4">
        <Field label="Name" htmlFor={ids.name}>
          <input
            id={ids.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={onEnter(save)}
            maxLength={100}
            className={fieldClass}
          />
        </Field>
        <Field label="Description" htmlFor={ids.description}>
          <textarea
            id={ids.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={500}
            className={cn(fieldClass, "h-auto py-2")}
          />
        </Field>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => setVisible(e.target.checked)}
            className="size-5 accent-[var(--copper)]"
          />
          <span className="font-semibold">Show in the shop</span>
        </label>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={save}
          disabled={!changed || pending}
          className="btn-copper !px-4 !py-2 text-sm disabled:opacity-40"
        >
          {pending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            "Save details"
          )}
        </button>
        {changed && (
          <button
            type="button"
            onClick={() => {
              setName(group.name);
              setDescription(group.description);
              setVisible(group.visible);
            }}
            className="btn-outline !px-4 !py-2 text-sm"
          >
            Undo
          </button>
        )}
      </div>
    </section>
  );
}

/** The color's photo link (https), until uploads arrive in milestone 4. */
export function PhotoField({ color }: { color: ColorStock }) {
  const id = useId();
  const { run, pending } = useCatalogAction();
  const [value, setValue] = useState(color.image ?? "");
  useEffect(() => setValue(color.image ?? ""), [color.image]);
  const changed = value.trim() !== (color.image ?? "");
  const invalid = Boolean(value.trim()) && !/^https:\/\/\S+$/.test(value.trim());
  const save = () => {
    if (invalid) {
      toast.error("Photo links start with https://");
      return;
    }
    void run(
      { action: "updatePhoto", productId: color.productId, imageUrl: value.trim() || null },
      value.trim() ? "Photo saved" : "Photo removed",
    );
  };
  return (
    <div className="flex flex-wrap items-end gap-2 px-4 py-3">
      <div className="min-w-56 flex-1">
        <label htmlFor={id} className="text-sm font-semibold">
          Photo link
        </label>
        <input
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onEnter(save)}
          placeholder="https://…"
          aria-invalid={invalid}
          className={cn(fieldClass, "mt-1 h-10")}
        />
      </div>
      <button
        type="button"
        onClick={save}
        disabled={!changed || pending}
        className="btn-outline !px-3 !py-2 text-sm disabled:opacity-40"
      >
        Save photo
      </button>
    </div>
  );
}

/** Price shown with an Edit button; saving creates the new Stripe price. */
export function PriceEditor({ row, itemName }: { row: InventoryRow; itemName: string }) {
  const { run, pending } = useCatalogAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(centsToInput(row.price));
  const label = `${itemName}${row.color ? `, ${row.color}` : ""}${row.variant ? `, size ${row.variant}` : ""}`;
  const save = async () => {
    const cents = parseDollars(value);
    if (cents === undefined || cents < 50)
      return void toast.error("Enter a price of $0.50 or more");
    if (cents === row.price) return setEditing(false);
    if (
      await run(
        { action: "changePrice", priceId: row.priceId, price: cents },
        `New price ${formatMoney(cents)}`,
      )
    ) {
      setEditing(false);
    }
  };
  if (!editing) {
    return (
      <span className="inline-flex items-center gap-1">
        {formatMoney(row.price)}
        <button
          type="button"
          onClick={() => {
            setValue(centsToInput(row.price));
            setEditing(true);
          }}
          className="inline-flex min-h-8 min-w-8 items-center justify-center rounded text-muted-foreground hover:text-copper"
          aria-label={`Change price, ${label}`}
        >
          <Pencil className="size-3.5" aria-hidden="true" />
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      $
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
          onEnter(() => void save())(e);
        }}
        inputMode="decimal"
        autoFocus
        aria-label={`New price, ${label}`}
        className={cn(fieldClass, "h-9 w-20 px-2")}
      />
      <button
        type="button"
        onClick={() => void save()}
        disabled={pending}
        className="text-sm font-semibold text-copper"
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "Save"}
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="text-sm text-muted-foreground"
      >
        Cancel
      </button>
    </span>
  );
}

export function RetireSizeButton({ row, itemName }: { row: InventoryRow; itemName: string }) {
  const { run, pending } = useCatalogAction();
  const label = `${itemName}${row.color ? ` – ${row.color}` : ""}${row.variant ? `, size ${row.variant}` : ""}`;
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (
          !window.confirm(
            `Stop selling ${label}? It disappears from the shop. Past orders aren't affected.`,
          )
        )
          return;
        void run({ action: "retireSize", priceId: row.priceId }, `${label} retired`);
      }}
      className="inline-flex min-h-10 min-w-10 items-center justify-center rounded text-muted-foreground hover:text-destructive"
      aria-label={`Retire size, ${label}`}
      title="Retire this size"
    >
      {pending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <Trash2 className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}

/** "+ Add size": label, price (defaults to the color's current price) and stock. */
export function AddSizeRow({ color }: { color: ColorStock }) {
  const { run, pending } = useCatalogAction();
  const [open, setOpen] = useState(false);
  const basePrice = color.rows[0]?.price;
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const add = async () => {
    const cents = price.trim() ? parseDollars(price) : basePrice;
    const inStock = parseStockInput(stock);
    if (!label.trim()) return void toast.error("Enter a size, like XL");
    if (cents === undefined || cents < 50)
      return void toast.error("Enter a price of $0.50 or more");
    if (inStock === undefined) return void toast.error("Stock must be a whole number, or empty");
    if (
      await run(
        {
          action: "addSize",
          productId: color.productId,
          label: label.trim(),
          price: cents,
          inStock: inStock ?? null,
        },
        `Size ${label.trim()} added`,
      )
    ) {
      setLabel("");
      setPrice("");
      setStock("");
      setOpen(false);
    }
  };
  if (!open) {
    return (
      <div className="px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-copper"
        >
          <Plus className="size-4" aria-hidden="true" /> Add size
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 bg-muted/30 px-4 py-3">
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={onEnter(() => void add())}
        placeholder="Size, e.g. XXL"
        maxLength={12}
        autoFocus
        aria-label="New size"
        className={cn(fieldClass, "h-10 w-32")}
      />
      <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
        $
        <input
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onKeyDown={onEnter(() => void add())}
          inputMode="decimal"
          placeholder={basePrice !== undefined ? centsToInput(basePrice) : "Price"}
          aria-label="New size price"
          className={cn(fieldClass, "h-10 w-20 px-2")}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
        In stock
        <input
          value={stock}
          onChange={(e) => setStock(e.target.value)}
          onKeyDown={onEnter(() => void add())}
          inputMode="numeric"
          placeholder="∞"
          aria-label="New size stock"
          className={cn(fieldClass, "h-10 w-20 text-right")}
        />
      </label>
      <button
        type="button"
        onClick={() => void add()}
        disabled={pending}
        className="btn-copper !px-4 !py-2 text-sm disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : "Add"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="text-sm text-muted-foreground"
      >
        Cancel
      </button>
    </div>
  );
}
