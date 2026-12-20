import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ArrowLeft, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { ProductImage } from "@bpf/ui/ProductImage";
import { Choice, Field, fieldClass } from "../../../components/admin/form";
import { RadioGroup } from "@bpf/ui/ui/radio-group";
import { NewProductPhoto } from "../../../components/admin/photo-upload";
import { SwatchInput } from "../../../components/admin/product-editing";
import { INVENTORY_QUERY_KEY } from "../../../components/admin/stock-editing";
import { catalogAction, centsToInput, parseDollars } from "../../../lib/admin-api";
import {
  MAX_COLORS,
  MAX_SIZES,
  STANDARD_SIZES,
  type CatalogAction,
  type TaxCategory,
} from "../../../lib/admin-catalog-core";
import { parseStockInput } from "../../../lib/admin-inventory-view";
import { cn } from "@bpf/shared/utils";

export const Route = createFileRoute("/admin/inventory/new")({
  head: () => ({
    meta: [
      { title: "New product | Beyond Physical Fitness" },
      { name: "description", content: "Add a product to the Beyond Physical Fitness shop." },
      { property: "og:title", content: "New product | Beyond Physical Fitness" },
      { property: "og:description", content: "Add a product to the Beyond Physical Fitness shop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: NewProductPage,
});

/** One size row: `price` empty means the default price. */
type SizeDraft = { label: string; price: string; stock: string };
/**
 * One color section, laid out like the colors on a product's page. With a single section the
 * color name is optional; `one` holds price and stock for a one-size product.
 */
type ColorDraft = {
  id: number;
  color: string;
  hex: string;
  photo: string;
  sizes: SizeDraft[];
  one: { price: string; stock: string };
};

let nextId = 1;
const emptyColor = (copyFrom?: ColorDraft): ColorDraft => ({
  id: nextId++,
  color: "",
  hex: "#888888",
  photo: "",
  // A new color starts with the same sizes and prices as the one before it; stock is per color.
  sizes: copyFrom?.sizes.map((s) => ({ ...s, stock: "" })) ?? [],
  one: { price: copyFrom?.one.price ?? "", stock: "" },
});

const sizeRank = (label: string) => {
  const i = (STANDARD_SIZES as readonly string[]).indexOf(label.toUpperCase());
  return i === -1 ? STANDARD_SIZES.length : i;
};
const MIN_PRICE = 50;

function NewProductPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ids = { name: useId(), description: useId(), price: useId() };
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [taxCategory, setTaxCategory] = useState<TaxCategory>("clothing");
  const [sized, setSized] = useState(true);
  const [price, setPrice] = useState("");
  const [visible, setVisible] = useState(true);
  const [colors, setColors] = useState<ColorDraft[]>(() => [emptyColor()]);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const updateColor = (id: number, patch: Partial<ColorDraft>) =>
    setColors((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const multi = colors.length > 1;

  // ---- validation (shown after the first submit)
  const defaultPrice = parseDollars(price);
  const priceOf = (text: string) => (text.trim() ? parseDollars(text) : defaultPrice);
  const usesDefault = colors.some((c) =>
    sized ? c.sizes.some((s) => !s.price.trim()) : !c.one.price.trim(),
  );
  const defaultBad = defaultPrice === undefined || defaultPrice < MIN_PRICE;
  const nameError = !name.trim() ? "Enter a name" : null;
  const priceError =
    (price.trim() || usesDefault) && defaultBad ? "Enter a price of $0.50 or more" : null;
  const colorErrors = colors.map((c, i): string[] => {
    const errors: string[] = [];
    const nm = c.color.trim().toUpperCase();
    if (multi && !nm) errors.push("Enter the color's name.");
    if (nm && colors.some((o, j) => j < i && o.color.trim().toUpperCase() === nm))
      errors.push("Each color needs a different name.");
    const rows = sized ? c.sizes : [c.one];
    if (sized && rows.length === 0) errors.push("Add at least one size.");
    if (rows.some((r) => r.price.trim() && (parseDollars(r.price) ?? 0) < MIN_PRICE))
      errors.push("Prices must be $0.50 or more.");
    if (rows.some((r) => parseStockInput(r.stock) === undefined))
      errors.push("Stock must be a whole number, or empty for unlimited.");
    return errors;
  });
  const valid = !nameError && !priceError && colorErrors.every((e) => e.length === 0);

  const rowsOf = (c: ColorDraft) =>
    sized
      ? c.sizes.map((s) => ({
          label: s.label,
          price: priceOf(s.price)!,
          inStock: parseStockInput(s.stock) ?? null,
        }))
      : [
          {
            label: null,
            price: priceOf(c.one.price)!,
            inStock: parseStockInput(c.one.stock) ?? null,
          },
        ];

  async function submit() {
    setSubmitted(true);
    if (!valid || saving) return;
    setSaving(true);
    const first = colors[0]!;
    const colored = multi || Boolean(first.color.trim());
    const action: CatalogAction = {
      action: "createProduct",
      name: name.trim(),
      description: description.trim(),
      imageUrl: first.photo || null,
      taxCategory,
      visible,
      sizes: rowsOf(first),
      ...(colored
        ? {
            colors: colors.map((c) => ({
              color: c.color.trim(),
              colorHex: c.hex,
              imageUrl: c.photo || null,
              sizes: rowsOf(c),
            })),
          }
        : {}),
    };
    try {
      const { key } = await catalogAction(action);
      await queryClient.invalidateQueries({ queryKey: INVENTORY_QUERY_KEY });
      toast.success(`${name.trim()} created${visible ? "" : " (hidden from the shop)"}`);
      void navigate({ to: "/admin/inventory/$key", params: { key: key! } });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the product");
      setSaving(false);
    }
  }

  const show = (error: string | null) => (submitted ? error : null);

  return (
    <form
      className="max-w-3xl pb-16"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        void submit();
        if (!valid) {
          requestAnimationFrame(() =>
            form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
          );
        }
      }}
    >
      <Link
        to="/admin/inventory"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Inventory
      </Link>
      <h1 className="mt-3 text-4xl font-bold uppercase">New product</h1>

      {/* Product details: everything shared by all colors and sizes. */}
      <div className="mt-6 space-y-5 rounded-xl border border-border bg-card p-5">
        <Field label="Name" htmlFor={ids.name} error={show(nameError)}>
          <input
            id={ids.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="BPF Hoodie"
            maxLength={100}
            aria-invalid={Boolean(show(nameError))}
            aria-describedby={show(nameError) ? `${ids.name}-error` : undefined}
            className={fieldClass}
          />
        </Field>
        <Field label="Description" htmlFor={ids.description} hint="Shown on the shop card.">
          <textarea
            id={ids.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            aria-describedby={`${ids.description}-hint`}
            maxLength={500}
            className={cn(fieldClass, "h-auto py-2")}
          />
        </Field>
        <Field
          label="Default price ($)"
          htmlFor={ids.price}
          hint="Used for every size unless you give a size its own price below."
          error={show(priceError)}
        >
          <input
            id={ids.price}
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="45"
            aria-invalid={Boolean(show(priceError))}
            className={cn(fieldClass, "w-32")}
          />
        </Field>
        <div className="flex flex-wrap gap-x-8 gap-y-5">
          <fieldset>
            <legend className="text-sm font-semibold">Type</legend>
            <p className="text-sm text-muted-foreground">Sets the sales-tax category.</p>
            <RadioGroup
              aria-label="Type"
              value={taxCategory}
              onValueChange={(value) => {
                if (value === "clothing" || value === "general") setTaxCategory(value);
              }}
              className="mt-2 flex flex-wrap gap-2"
            >
              {(
                [
                  ["clothing", "Clothing"],
                  ["general", "Other goods"],
                ] as const
              ).map(([value, label]) => (
                <Choice key={value} value={value}>
                  {label}
                </Choice>
              ))}
            </RadioGroup>
          </fieldset>
          <fieldset>
            <legend className="text-sm font-semibold">Sizes</legend>
            <p className="text-sm text-muted-foreground">You add the sizes below.</p>
            <RadioGroup
              aria-label="Sizes"
              value={sized ? "sized" : "one-size"}
              onValueChange={(value) => setSized(value === "sized")}
              className="mt-2 flex flex-wrap gap-2"
            >
              <Choice value="sized">Comes in sizes</Choice>
              <Choice value="one-size">One size</Choice>
            </RadioGroup>
          </fieldset>
        </div>
        <label className="flex items-center gap-3">
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => setVisible(e.target.checked)}
            className="size-5 accent-[var(--copper)]"
          />
          <span>
            <span className="font-semibold">Show in the shop now</span>
            <span className="block text-sm text-muted-foreground">
              Turn off to set it up first; you can show it later from its page.
            </span>
          </span>
        </label>
      </div>

      {/* One section per color, like the product page. */}
      <div className="mt-5 space-y-4">
        {colors.map((c, i) => (
          <ColorCard
            key={c.id}
            card={c}
            index={i}
            multi={multi}
            sized={sized}
            defaultPrice={defaultPrice}
            errors={submitted ? colorErrors[i]! : []}
            submitted={submitted}
            onChange={(patch) => updateColor(c.id, patch)}
            onRemove={() => setColors((list) => list.filter((x) => x.id !== c.id))}
          />
        ))}
        {colors.length < MAX_COLORS && (
          <button
            type="button"
            onClick={() => setColors((list) => [...list, emptyColor(list[list.length - 1])])}
            className="btn-outline !px-4 !py-2 text-sm"
          >
            <Plus className="size-4" aria-hidden="true" /> Add another color
          </button>
        )}
      </div>

      <div className="mt-6 flex gap-3">
        <button type="submit" disabled={saving} className="btn-copper disabled:opacity-60">
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Creating…
            </>
          ) : (
            "Create product"
          )}
        </button>
        <Link to="/admin/inventory" className="btn-outline">
          Cancel
        </Link>
      </div>
    </form>
  );
}

function ColorCard({
  card: c,
  index,
  multi,
  sized,
  defaultPrice,
  errors,
  submitted,
  onChange,
  onRemove,
}: {
  card: ColorDraft;
  index: number;
  multi: boolean;
  sized: boolean;
  defaultPrice: number | undefined;
  errors: string[];
  submitted: boolean;
  onChange: (patch: Partial<ColorDraft>) => void;
  onRemove: () => void;
}) {
  const errorId = useId();
  const customId = useId();
  const [picking, setPicking] = useState(c.sizes.length === 0);
  const [custom, setCustom] = useState("");
  const named = Boolean(c.color.trim());
  const cardName = c.color.trim() || (multi ? `Color ${index + 1}` : "this product");
  const pricePlaceholder = defaultPrice !== undefined ? centsToInput(defaultPrice) : "Default";
  const colorError = errors.find(
    (e) => e === "Enter the color's name." || e === "Each color needs a different name.",
  );
  const sizeError = errors.includes("Add at least one size.");

  const hasSize = (label: string) =>
    c.sizes.some((s) => s.label.toUpperCase() === label.toUpperCase());
  const addSize = (label: string) => {
    const l = label.trim();
    if (!l || hasSize(l) || c.sizes.length >= MAX_SIZES) return;
    // Stable sort: standard sizes small to large, custom sizes after in the order added.
    onChange({
      sizes: [...c.sizes, { label: l, price: "", stock: "" }].sort(
        (a, b) => sizeRank(a.label) - sizeRank(b.label),
      ),
    });
  };
  const updateSize = (label: string, patch: Partial<SizeDraft>) =>
    onChange({ sizes: c.sizes.map((s) => (s.label === label ? { ...s, ...patch } : s)) });
  const rows: SizeDraft[] = sized ? c.sizes : [{ label: "", ...c.one }];

  return (
    <section
      aria-label={multi || named ? cardName : "Sizes, stock and photo"}
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <ProductImage src={c.photo || undefined} alt="" className="size-12 shrink-0 rounded-md" />
        <input
          value={c.color}
          onChange={(e) => onChange({ color: e.target.value })}
          placeholder={multi ? "Color name, e.g. Black" : "Color (optional), e.g. Black"}
          maxLength={30}
          aria-label={multi ? `Color ${index + 1} name` : "Color (optional)"}
          aria-invalid={Boolean(colorError)}
          aria-describedby={colorError ? `${errorId}-color` : undefined}
          className={cn(fieldClass, "h-10 w-56 font-semibold")}
        />
        {(multi || named) && (
          <SwatchInput
            value={c.hex}
            onChange={(hex) => onChange({ hex })}
            label={`${cardName} swatch`}
          />
        )}
        {multi && (
          <button
            type="button"
            onClick={onRemove}
            className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-destructive"
            aria-label={`Remove ${cardName}`}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {rows.length > 0 && (
        <ul className="divide-y divide-border">
          {rows.map((s, i) => {
            const what = `${cardName}${s.label ? `, size ${s.label}` : ""}`;
            const setRow = (patch: Partial<SizeDraft>) =>
              sized ? updateSize(s.label, patch) : onChange({ one: { ...c.one, ...patch } });
            const priceError =
              submitted && Boolean(s.price.trim()) && (parseDollars(s.price) ?? 0) < MIN_PRICE;
            const stockError = submitted && parseStockInput(s.stock) === undefined;
            return (
              <li
                key={s.label || "one"}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3"
              >
                <div className="min-w-24 flex-1">
                  <p className="font-semibold">{s.label || "One size"}</p>
                  <label className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                    Price $
                    <input
                      inputMode="decimal"
                      value={s.price}
                      onChange={(e) => setRow({ price: e.target.value })}
                      placeholder={pricePlaceholder}
                      aria-label={`Price, ${what} (empty uses the default price)`}
                      aria-invalid={priceError}
                      aria-describedby={priceError ? `${errorId}-${i}-price` : undefined}
                      className={cn(fieldClass, "h-9 w-20 px-2")}
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  In stock
                  <input
                    inputMode="numeric"
                    value={s.stock}
                    onChange={(e) => setRow({ stock: e.target.value })}
                    placeholder="∞"
                    aria-label={`In stock, ${what} (empty for unlimited)`}
                    aria-invalid={stockError}
                    aria-describedby={stockError ? `${errorId}-${i}-stock` : undefined}
                    className={cn(fieldClass, "h-10 w-20 text-right font-semibold tabular-nums")}
                  />
                </label>
                {sized && (
                  <button
                    type="button"
                    onClick={() => onChange({ sizes: c.sizes.filter((x) => x.label !== s.label) })}
                    className="inline-flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-destructive"
                    aria-label={`Remove size ${s.label} from ${cardName}`}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
                {priceError && (
                  <p
                    id={`${errorId}-${i}-price`}
                    role="alert"
                    className="w-full text-sm text-destructive"
                  >
                    Price must be $0.50 or more.
                  </p>
                )}
                {stockError && (
                  <p
                    id={`${errorId}-${i}-stock`}
                    role="alert"
                    className="w-full text-sm text-destructive"
                  >
                    Stock must be a whole number, or empty for unlimited.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sized && (
        <div className={cn("px-4 py-3", rows.length > 0 && "border-t border-border")}>
          {!picking ? (
            <button
              type="button"
              onClick={() => setPicking(true)}
              aria-invalid={sizeError}
              aria-describedby={sizeError ? `${errorId}-size` : undefined}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-copper"
            >
              <Plus className="size-4" aria-hidden="true" /> Add size
            </button>
          ) : (
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label={`Add sizes to ${cardName}`}
            >
              {STANDARD_SIZES.filter((s) => !hasSize(s)).map((s) => (
                <Choice key={s} label={`Add size ${s} to ${cardName}`} onClick={() => addSize(s)}>
                  + {s}
                </Choice>
              ))}
              <label htmlFor={customId} className="sr-only">
                Other size for {cardName}
              </label>
              <input
                id={customId}
                aria-invalid={sizeError}
                aria-describedby={sizeError ? `${errorId}-size` : undefined}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addSize(custom);
                    setCustom("");
                  }
                }}
                placeholder="Other size"
                maxLength={12}
                className={cn(fieldClass, "h-11 w-32")}
              />
              <button
                type="button"
                onClick={() => {
                  addSize(custom);
                  setCustom("");
                }}
                className="btn-outline !px-3 !py-2 text-sm"
                aria-label={`Add the other size to ${cardName}`}
              >
                <Plus className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setPicking(false)}
                className="ml-auto text-sm text-muted-foreground hover:text-foreground"
              >
                Done
              </button>
            </div>
          )}
        </div>
      )}

      <div className="border-t border-border px-4 py-3">
        <NewProductPhoto
          value={c.photo}
          onChange={(url) => onChange({ photo: url })}
          label={cardName}
        />
      </div>

      {colorError && (
        <p
          id={`${errorId}-color`}
          role="alert"
          className="border-t border-border px-4 py-3 text-sm text-destructive"
        >
          {colorError}
        </p>
      )}
      {sizeError && (
        <p
          id={`${errorId}-size`}
          role="alert"
          className="border-t border-border px-4 py-3 text-sm text-destructive"
        >
          Add at least one size.
        </p>
      )}
    </section>
  );
}
