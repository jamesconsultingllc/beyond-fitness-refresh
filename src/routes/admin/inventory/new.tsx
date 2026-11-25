import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ArrowLeft, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { INVENTORY_QUERY_KEY } from "@/components/admin/stock-editing";
import { catalogAction, centsToInput, parseDollars } from "@/lib/admin-api";
import { MAX_COLORS, MAX_SIZES, type TaxCategory } from "@/lib/admin-catalog-core";
import { parseStockInput } from "@/lib/admin-inventory-view";
import { Choice, Field, fieldClass } from "@/components/admin/form";
import { STANDARD_SIZES } from "@/lib/admin-catalog-core";
import { NewProductPhoto } from "@/components/admin/photo-upload";
import { SwatchInput } from "@/components/admin/product-editing";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/inventory/new")({
  component: NewProductPage,
});

const QUICK_SIZES = STANDARD_SIZES;

type SizeDraft = { label: string; price: string; stock: string };
/** A color on the New product form; `stock` is keyed by size label ("" for one size). */
type ColorDraft = {
  id: number;
  name: string;
  hex: string;
  photo: string;
  stock: Record<string, string>;
};
let nextColorId = 1;

function NewProductPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ids = {
    name: useId(),
    description: useId(),
    price: useId(),
    photo: useId(),
    custom: useId(),
  };
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [taxCategory, setTaxCategory] = useState<TaxCategory>("clothing");
  const [sized, setSized] = useState(true);
  const [price, setPrice] = useState("");
  const [oneSizeStock, setOneSizeStock] = useState("");
  const [sizes, setSizes] = useState<SizeDraft[]>([]);
  const [custom, setCustom] = useState("");
  const [picking, setPicking] = useState(false);
  const [photo, setPhoto] = useState("");
  const [colors, setColors] = useState<ColorDraft[]>([]);
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const defaultPrice = parseDollars(price);
  const hasSize = (label: string) =>
    sizes.some((s) => s.label.toUpperCase() === label.toUpperCase());
  const addSize = (label: string) => {
    const l = label.trim();
    if (!l || hasSize(l) || sizes.length >= MAX_SIZES) return;
    setSizes((s) => [...s, { label: l, price: "", stock: "" }]);
  };
  const toggleQuick = (label: string) =>
    hasSize(label)
      ? setSizes((s) => s.filter((x) => x.label.toUpperCase() !== label.toUpperCase()))
      : addSize(label);
  const updateSize = (i: number, patch: Partial<SizeDraft>) =>
    setSizes((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const addColor = () =>
    setColors((c) =>
      c.length >= MAX_COLORS
        ? c
        : [
            ...c,
            // The first color takes over the photo already chosen.
            {
              id: nextColorId++,
              name: "",
              hex: "#888888",
              photo: c.length ? "" : photo,
              stock: {},
            },
          ],
    );
  const updateColor = (id: number, patch: Partial<ColorDraft>) =>
    setColors((c) => c.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const sizeKeys = sized ? sizes.map((s) => s.label) : [""];
  const colored = colors.length > 0;

  // Validation (shown after the first submit).
  const nameError = !name.trim() ? "Enter a name" : null;
  const priceOf = (s: SizeDraft) => (s.price.trim() ? parseDollars(s.price) : defaultPrice);
  const priceError =
    (!sized || sizes.some((s) => !s.price.trim())) &&
    (defaultPrice === undefined || defaultPrice < 50)
      ? "Enter a price of $0.50 or more"
      : null;
  const sizeErrors = sizes.map((s) => {
    const p = priceOf(s);
    if (s.price.trim() && (p === undefined || p < 50)) return "Price must be $0.50 or more";
    if (!colored && parseStockInput(s.stock) === undefined) return "Stock must be a whole number";
    return null;
  });
  const colorErrors = colors.map((c, i) => {
    const nm = c.name.trim().toUpperCase();
    if (!nm) return "Enter the color's name";
    if (colors.some((o, j) => j < i && o.name.trim().toUpperCase() === nm))
      return "Each color needs a different name";
    if (sizeKeys.some((k) => parseStockInput(c.stock[k] ?? "") === undefined))
      return "Stock must be a whole number";
    return null;
  });
  const sizesError = sized && sizes.length === 0 ? "Add at least one size" : null;
  const photoError =
    photo.trim() && !/^https:\/\/\S+$/.test(photo.trim())
      ? "Photo links start with https://"
      : null;
  const stockError =
    !sized && !colored && parseStockInput(oneSizeStock) === undefined
      ? "Stock must be a whole number"
      : null;
  const valid =
    !nameError &&
    !priceError &&
    !sizesError &&
    !photoError &&
    !stockError &&
    sizeErrors.every((e) => !e) &&
    colorErrors.every((e) => !e);

  async function submit() {
    setSubmitted(true);
    if (!valid || saving) return;
    setSaving(true);
    try {
      const { key } = await catalogAction({
        action: "createProduct",
        name: name.trim(),
        description: description.trim(),
        imageUrl: photo.trim() || null,
        taxCategory,
        visible,
        sizes: sized
          ? sizes.map((s) => ({
              label: s.label,
              price: priceOf(s)!,
              inStock: parseStockInput(s.stock) ?? null,
            }))
          : [{ label: null, price: defaultPrice!, inStock: parseStockInput(oneSizeStock) ?? null }],
        ...(colored
          ? {
              colors: colors.map((c) => ({
                color: c.name.trim(),
                colorHex: c.hex,
                imageUrl: c.photo || null,
                stock: sizeKeys.map((k) => parseStockInput(c.stock[k] ?? "") ?? null),
              })),
            }
          : {}),
      });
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
      className="max-w-2xl pb-16"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Link
        to="/admin/inventory"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" /> Inventory
      </Link>
      <h1 className="mt-3 text-4xl font-bold uppercase">New product</h1>

      <div className="mt-6 space-y-5 rounded-xl border border-border bg-card p-5">
        <Field label="Name" htmlFor={ids.name} error={show(nameError)}>
          <input
            id={ids.name}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="BPF Hoodie"
            maxLength={100}
            aria-invalid={Boolean(show(nameError))}
            className={fieldClass}
          />
        </Field>
        <Field label="Description" htmlFor={ids.description} hint="Shown on the shop card.">
          <textarea
            id={ids.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={500}
            className={cn(fieldClass, "h-auto py-2")}
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-semibold">Type</legend>
          <p className="text-sm text-muted-foreground">Sets the sales-tax category.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["clothing", "Clothing"],
                ["general", "Other goods"],
              ] as const
            ).map(([value, label]) => (
              <Choice
                key={value}
                checked={taxCategory === value}
                onClick={() => setTaxCategory(value)}
              >
                {label}
              </Choice>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="mt-5 space-y-5 rounded-xl border border-border bg-card p-5">
        <fieldset>
          <legend className="text-sm font-semibold">Sizes</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            <Choice checked={sized} onClick={() => setSized(true)}>
              Comes in sizes
            </Choice>
            <Choice checked={!sized} onClick={() => setSized(false)}>
              One size
            </Choice>
          </div>
        </fieldset>

        <Field
          label={sized ? "Price for every size" : "Price"}
          htmlFor={ids.price}
          hint={sized ? "You can give a size its own price below." : undefined}
          error={show(priceError)}
        >
          <div className="relative w-40">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
              $
            </span>
            <input
              id={ids.price}
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="45"
              aria-invalid={Boolean(show(priceError))}
              className={cn(fieldClass, "pl-7")}
            />
          </div>
        </Field>

        {sized ? (
          <div>
            <p className="text-sm font-semibold">Sizes</p>
            {sizes.length === 0 && !picking && (
              <p className="mt-1 text-sm text-muted-foreground">No sizes yet.</p>
            )}
            {!picking ? (
              <button
                type="button"
                onClick={() => setPicking(true)}
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-copper"
              >
                <Plus className="size-4" aria-hidden="true" /> Add size
              </button>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-muted/30 p-3">
                {QUICK_SIZES.filter((s) => !hasSize(s)).map((s) => (
                  <Choice key={s} label={`Add size ${s}`} onClick={() => toggleQuick(s)}>
                    + {s}
                  </Choice>
                ))}
                <div className="flex gap-2">
                  <label htmlFor={ids.custom} className="sr-only">
                    Other size
                  </label>
                  <input
                    id={ids.custom}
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
                    className={cn(fieldClass, "w-32")}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      addSize(custom);
                      setCustom("");
                    }}
                    className="btn-outline !px-3 !py-2 text-sm"
                    aria-label="Add this size"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setPicking(false)}
                  className="ml-auto text-sm text-muted-foreground hover:text-foreground"
                >
                  Done
                </button>
              </div>
            )}
            {show(sizesError) && <p className="mt-2 text-sm text-destructive">{sizesError}</p>}
            {sizes.length > 0 && (
              <ul className="mt-4 divide-y divide-border rounded-lg border border-border">
                {sizes.map((s, i) => (
                  <li key={s.label} className="flex flex-wrap items-center gap-3 px-3 py-2">
                    <span className="w-14 font-semibold">{s.label}</span>
                    <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      Price $
                      <input
                        inputMode="decimal"
                        value={s.price}
                        onChange={(e) => updateSize(i, { price: e.target.value })}
                        placeholder={defaultPrice !== undefined ? centsToInput(defaultPrice) : "—"}
                        aria-label={`Price for size ${s.label}`}
                        className={cn(fieldClass, "h-10 w-20")}
                      />
                    </label>
                    {!colored && (
                      <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                        In stock
                        <input
                          inputMode="numeric"
                          value={s.stock}
                          onChange={(e) => updateSize(i, { stock: e.target.value })}
                          placeholder="∞"
                          aria-label={`In stock for size ${s.label}`}
                          className={cn(fieldClass, "h-10 w-20 text-right")}
                        />
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => setSizes((x) => x.filter((_, j) => j !== i))}
                      className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-destructive"
                      aria-label={`Remove size ${s.label}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                    {submitted && sizeErrors[i] && (
                      <p className="w-full text-sm text-destructive">{sizeErrors[i]}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : colored ? null : (
          <Field label="In stock" hint="Leave empty for unlimited." error={show(stockError)}>
            <input
              inputMode="numeric"
              value={oneSizeStock}
              onChange={(e) => setOneSizeStock(e.target.value)}
              placeholder="∞"
              aria-label="In stock"
              className={cn(fieldClass, "w-28 text-right")}
            />
          </Field>
        )}
      </div>

      <div className="mt-5 space-y-5 rounded-xl border border-border bg-card p-5">
        {!colored && (
          <Field
            label="Photo (optional)"
            hint="Upload now or add it later from the product's page."
          >
            <NewProductPhoto value={photo} onChange={setPhoto} />
          </Field>
        )}
        <div>
          <p className="text-sm font-semibold">Colors (optional)</p>
          <p className="text-sm text-muted-foreground">
            {colored
              ? "Each color has its own photo and stock. Prices are shared."
              : "Sell it in several colors? Add them here, or later from the product's page."}
          </p>
          {colors.map((c, i) => (
            <div key={c.id} className="mt-3 space-y-3 rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={c.name}
                  onChange={(e) => updateColor(c.id, { name: e.target.value })}
                  placeholder={i === 0 ? "Black" : "Color name"}
                  maxLength={30}
                  aria-label={`Color ${i + 1} name`}
                  aria-invalid={Boolean(submitted && colorErrors[i])}
                  aria-describedby={submitted && colorErrors[i] ? `color-error-${c.id}` : undefined}
                  className={cn(fieldClass, "h-10 w-44")}
                />
                <SwatchInput
                  value={c.hex}
                  onChange={(hex) => updateColor(c.id, { hex })}
                  label={`Color ${i + 1} swatch`}
                />
                <button
                  type="button"
                  onClick={() => setColors((x) => x.filter((o) => o.id !== c.id))}
                  className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-destructive"
                  aria-label={`Remove color ${c.name || i + 1}`}
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-wrap gap-3">
                {sizeKeys.map((k) => (
                  <label
                    key={k}
                    className="flex items-center gap-1.5 text-sm text-muted-foreground"
                  >
                    {k || "In stock"}
                    <input
                      inputMode="numeric"
                      value={c.stock[k] ?? ""}
                      onChange={(e) =>
                        updateColor(c.id, { stock: { ...c.stock, [k]: e.target.value } })
                      }
                      placeholder="∞"
                      aria-label={`${c.name || `Color ${i + 1}`} ${k ? `size ${k} ` : ""}in stock`}
                      className={cn(fieldClass, "h-10 w-16 text-right")}
                    />
                  </label>
                ))}
                {sized && sizes.length === 0 && (
                  <span className="text-sm text-muted-foreground">
                    Add sizes above to set stock.
                  </span>
                )}
              </div>
              <NewProductPhoto
                value={c.photo}
                onChange={(url) => updateColor(c.id, { photo: url })}
                label={c.name.trim() || `color ${i + 1}`}
              />
              {submitted && colorErrors[i] && (
                <p id={`color-error-${c.id}`} className="text-sm text-destructive">
                  {colorErrors[i]}
                </p>
              )}
            </div>
          ))}
          {colors.length < MAX_COLORS && (
            <button
              type="button"
              onClick={addColor}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-copper"
            >
              <Plus className="size-4" aria-hidden="true" />{" "}
              {colored ? "Add another color" : "Add colors"}
            </button>
          )}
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
              Leave off to set it up first; you can show it later from its page.
            </span>
          </span>
        </label>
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
