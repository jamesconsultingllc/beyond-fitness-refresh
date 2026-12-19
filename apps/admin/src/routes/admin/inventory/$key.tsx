import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { ProductImage } from "@bpf/ui/ProductImage";
import {
  ColorDot,
  InventoryGate,
  RowStatus,
  SaveBar,
  StockInput,
  isEdited,
  useStockEditor,
  type StockEditor,
} from "../../../components/admin/stock-editing";
import {
  AddColorForm,
  AddSizeRow,
  ArchiveItem,
  ColorActions,
  ColorEditor,
  ItemDetails,
  PriceEditor,
  RetireSizeButton,
} from "../../../components/admin/product-editing";
import { PhotoEditor } from "../../../components/admin/photo-upload";
import type { InventoryRow } from "../../../lib/admin-inventory-core";
import {
  groupInventory,
  groupStatusText,
  type ColorStock,
  type InventoryGroup,
} from "../../../lib/admin-inventory-view";
import { cn } from "@bpf/shared/utils";

export const Route = createFileRoute("/admin/inventory/$key")({
  head: () => ({
    meta: [
      { title: "Product inventory | Beyond Physical Fitness" },
      { name: "description", content: "Manage a Beyond Physical Fitness product and its stock." },
      { property: "og:title", content: "Product inventory | Beyond Physical Fitness" },
      {
        property: "og:description",
        content: "Manage a Beyond Physical Fitness product and its stock.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ProductStockPage,
});

function ProductStockPage() {
  const { key } = Route.useParams();
  return <InventoryGate>{(rows) => <ProductStock rows={rows} groupKey={key} />}</InventoryGate>;
}

function BackLink() {
  return (
    <Link
      to="/admin/inventory"
      className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" aria-hidden="true" /> Inventory
    </Link>
  );
}

function ProductStock({ rows, groupKey }: { rows: InventoryRow[]; groupKey: string }) {
  const navigate = useNavigate();
  const groups = useMemo(() => groupInventory(rows), [rows]);
  const group = groups.find((g) => g.key === groupKey);
  const goTo = (key: string) => {
    if (key !== groupKey) void navigate({ to: "/admin/inventory/$key", params: { key } });
  };
  const editor = useStockEditor(group?.rows ?? []);
  // Colors that need attention start open (all of them when there's only one color).
  const [open, setOpen] = useState<Set<string>>(() => {
    if (!group) return new Set();
    if (group.colors.length === 1) return new Set([group.colors[0]!.productId]);
    const attention = group.colors.filter((c) =>
      c.rows.some((r) => r.status === "low" || r.status === "sold_out"),
    );
    return new Set(
      (attention.length ? attention : group.colors.slice(0, 1)).map((c) => c.productId),
    );
  });
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = new Set(o);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  if (!group) {
    return (
      <div>
        <BackLink />
        <p className="mt-6 rounded-xl border border-border bg-card p-8 text-center text-muted-foreground">
          This product isn't managed by the shop admin any more. It may have been archived or had
          its shop tag removed in Stripe.
        </p>
      </div>
    );
  }

  return (
    <form
      className="pb-24"
      onSubmit={(e) => {
        e.preventDefault();
        void editor.saveAll();
      }}
    >
      <BackLink />
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-4xl font-bold uppercase">{group.name}</h1>
        <p className="text-sm text-muted-foreground">{groupStatusText(group)}</p>
      </div>
      {group.colors.length > 1 && (
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <p className="text-muted-foreground">
            {group.colors.length} colors · {group.rows.length} sizes in total
          </p>
          <button
            type="button"
            onClick={() =>
              setOpen(
                open.size === group.colors.length
                  ? new Set()
                  : new Set(group.colors.map((c) => c.productId)),
              )
            }
            className="text-sm font-semibold text-copper underline-offset-4 hover:underline"
          >
            {open.size === group.colors.length ? "Collapse all" : "Expand all"}
          </button>
        </div>
      )}

      <div className="mt-6">
        <ItemDetails group={group} />
      </div>

      <div className="mt-6 space-y-6">
        {group.colors.map((c) => (
          <ColorSection
            key={c.productId}
            color={c}
            name={group.name}
            group={group}
            groups={groups}
            onMoved={goTo}
            editor={editor}
            open={open.has(c.productId)}
            collapsible={group.colors.length > 1}
            onToggle={() => toggle(c.productId)}
          />
        ))}
      </div>

      <div className="mt-4">
        <AddColorForm group={group} onAdded={goTo} />
      </div>

      <p className="mt-4 text-sm text-muted-foreground">
        Leave In stock empty for unlimited (not tracked). Setting 0 marks a size sold out; any
        number above 0 makes it available again.
      </p>
      <SaveBar editor={editor} />
      <div className="mt-10">
        <ArchiveItem group={group} onArchived={() => void navigate({ to: "/admin/inventory" })} />
      </div>
    </form>
  );
}

function ColorSection({
  color: c,
  name,
  group,
  groups,
  onMoved,
  editor,
  open,
  collapsible,
  onToggle,
}: {
  color: ColorStock;
  name: string;
  group: InventoryGroup;
  groups: InventoryGroup[];
  onMoved: (key: string) => void;
  editor: StockEditor;
  open: boolean;
  collapsible: boolean;
  onToggle: () => void;
}) {
  const setAllId = useId();
  const bodyId = useId();
  const expanded = open || !collapsible;
  const edits = c.rows.filter((r) => isEdited(r, editor.drafts)).length;
  const [setAll, setSetAll] = useState("");
  const heading = c.color ?? (c.rows.length > 1 ? "Sizes" : "Stock");
  const multi = c.rows.length > 1;

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div
        className={cn(
          "flex flex-wrap items-center gap-4 px-4 py-3",
          expanded && "border-b border-border",
        )}
      >
        <ProductImage src={c.image ?? undefined} alt="" className="size-12 shrink-0 rounded-md" />
        <h2 className="min-w-0 flex-1">
          {collapsible ? (
            <button
              type="button"
              onClick={onToggle}
              aria-expanded={expanded}
              aria-controls={bodyId}
              className="flex w-full items-center gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronDown
                className={cn("size-5 shrink-0 transition-transform", !expanded && "-rotate-90")}
                aria-hidden="true"
              />
              <ColorDot hex={c.colorHex} className="size-4" />
              <span className="text-2xl font-bold uppercase">{heading}</span>
            </button>
          ) : (
            <span className="flex items-center gap-2 text-2xl font-bold uppercase">
              <ColorDot hex={c.colorHex} className="size-4" />
              {heading}
            </span>
          )}
          {!expanded && (
            <span className="mt-1 flex flex-wrap gap-x-2 text-sm">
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
              {edits > 0 && (
                <span className="font-semibold text-copper">
                  · {edits} unsaved {edits === 1 ? "edit" : "edits"}
                </span>
              )}
            </span>
          )}
        </h2>
        {c.color && expanded && <ColorEditor color={c} />}
        {multi && expanded && (
          <div className="flex items-center gap-2">
            <label htmlFor={setAllId} className="text-sm text-muted-foreground">
              Set all sizes to
            </label>
            <input
              id={setAllId}
              inputMode="numeric"
              value={setAll}
              onChange={(e) => setSetAll(e.target.value)}
              placeholder="0"
              className="h-10 w-16 rounded-md border border-border bg-background px-2 text-right font-semibold tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button
              type="button"
              onClick={() => {
                if (!/^\d{1,6}$/.test(setAll.trim())) return;
                editor.setMany(
                  c.rows.map((r) => r.priceId),
                  setAll.trim(),
                );
              }}
              className="btn-outline !px-3 !py-2 text-sm"
            >
              Apply
            </button>
          </div>
        )}
      </div>
      <div id={bodyId} hidden={!expanded} className="divide-y divide-border">
        <ul className="divide-y divide-border">
          {c.rows.map((r) => {
            const label = `In stock, ${name}${c.color ? `, ${c.color}` : ""}${r.variant ? `, size ${r.variant}` : ""}`;
            return (
              <li
                key={r.priceId}
                className={cn(
                  "flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3",
                  isEdited(r, editor.drafts) && "bg-copper/5",
                )}
              >
                <div className="min-w-24 flex-1">
                  <p className="font-semibold">{r.variant ?? "One size"}</p>
                  <p className="text-sm text-muted-foreground">
                    <PriceEditor row={r} itemName={name} />
                  </p>
                </div>
                <RowStatus row={r} editor={editor} />
                <StockInput row={r} editor={editor} label={label} />
                {c.rows.length > 1 && <RetireSizeButton row={r} itemName={name} />}
              </li>
            );
          })}
        </ul>
        {c.rows.some((r) => r.variant) && <AddSizeRow color={c} />}
        <PhotoEditor
          productId={c.productId}
          image={c.image}
          label={`${name}${c.color ? ` – ${c.color}` : ""}`}
        />
        <ColorActions color={c} group={group} groups={groups} onMoved={onMoved} />
      </div>
    </section>
  );
}
