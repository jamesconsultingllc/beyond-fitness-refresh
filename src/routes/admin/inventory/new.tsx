import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { ArrowLeft, Loader2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { INVENTORY_QUERY_KEY } from "@/components/admin/stock-editing";
import { catalogAction, centsToInput, parseDollars } from "@/lib/admin-api";
import { MAX_SIZES, type TaxCategory } from "@/lib/admin-catalog-core";
import { parseStockInput } from "@/lib/admin-inventory-view";
import { Choice, Field, fieldClass } from "@/components/admin/form";
import { RadioGroup } from "@/components/ui/radio-group";
import { NewProductPhoto } from "@/components/admin/photo-upload";
import { cn } from "@/lib/utils";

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

const QUICK_SIZES = ["XS", "S", "M", "L", "XL", "XXL"];

type SizeDraft = { label: string; price: string; stock: string };

function NewProductPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const ids = {
    name: useId(),
    description: useId(),
    price: useId(),
    photo: useId(),
    custom: useId(),
    stock: useId(),
  };
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [taxCategory, setTaxCategory] = useState<TaxCategory>("clothing");
  const [sized, setSized] = useState(true);
  const [price, setPrice] = useState("");
  const [oneSizeStock, setOneSizeStock] = useState("");
  const [sizes, setSizes] = useState<SizeDraft[]>([]);
  const [custom, setCustom] = useState("");
  const [photo, setPhoto] = useState("");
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
    return {
      price: s.price.trim() && (p === undefined || p < 50) ? "Price must be $0.50 or more" : null,
      stock: parseStockInput(s.stock) === undefined ? "Stock must be a whole number" : null,
    };
  });
  const sizesError = sized && sizes.length === 0 ? "Add at least one size" : null;
  const photoError =
    photo.trim() && !/^https:\/\/\S+$/.test(photo.trim())
      ? "Photo links start with https://"
      : null;
  const stockError =
    !sized && parseStockInput(oneSizeStock) === undefined ? "Stock must be a whole number" : null;
  const valid =
    !nameError &&
    !priceError &&
    !sizesError &&
    !photoError &&
    !stockError &&
    sizeErrors.every((e) => !e.price && !e.stock);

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
      </div>

      <div className="mt-5 space-y-5 rounded-xl border border-border bg-card p-5">
        <fieldset>
          <legend className="text-sm font-semibold">Sizes</legend>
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
              aria-describedby={
                [
                  ...(sized ? [`${ids.price}-hint`] : []),
                  ...(show(priceError) ? [`${ids.price}-error`] : []),
                ].join(" ") || undefined
              }
              className={cn(fieldClass, "pl-7")}
            />
          </div>
        </Field>

        {sized ? (
          <div>
            <p className="text-sm font-semibold">Pick sizes</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {QUICK_SIZES.map((s) => (
                <Choice key={s} checked={hasSize(s)} onClick={() => toggleQuick(s)}>
                  {s}
                </Choice>
              ))}
              <div className="flex gap-2">
                <label htmlFor={ids.custom} className="sr-only">
                  Other size
                </label>
                <input
                  id={ids.custom}
                  aria-invalid={Boolean(show(sizesError))}
                  aria-describedby={show(sizesError) ? `${ids.custom}-error` : undefined}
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
            </div>
            {show(sizesError) && (
              <p id={`${ids.custom}-error`} role="alert" className="mt-2 text-sm text-destructive">
                {sizesError}
              </p>
            )}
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
                        aria-invalid={Boolean(show(sizeErrors[i]!.price))}
                        aria-describedby={
                          show(sizeErrors[i]!.price) ? `${ids.custom}-${i}-price-error` : undefined
                        }
                        className={cn(fieldClass, "h-10 w-20")}
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
                      In stock
                      <input
                        inputMode="numeric"
                        value={s.stock}
                        onChange={(e) => updateSize(i, { stock: e.target.value })}
                        placeholder="∞"
                        aria-label={`In stock for size ${s.label}`}
                        aria-invalid={Boolean(show(sizeErrors[i]!.stock))}
                        aria-describedby={
                          show(sizeErrors[i]!.stock) ? `${ids.custom}-${i}-stock-error` : undefined
                        }
                        className={cn(fieldClass, "h-10 w-20 text-right")}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setSizes((x) => x.filter((_, j) => j !== i))}
                      className="ml-auto inline-flex min-h-10 min-w-10 items-center justify-center text-muted-foreground hover:text-destructive"
                      aria-label={`Remove size ${s.label}`}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                    {show(sizeErrors[i]!.price) && (
                      <p
                        id={`${ids.custom}-${i}-price-error`}
                        role="alert"
                        className="w-full text-sm text-destructive"
                      >
                        {sizeErrors[i]!.price}
                      </p>
                    )}
                    {show(sizeErrors[i]!.stock) && (
                      <p
                        id={`${ids.custom}-${i}-stock-error`}
                        role="alert"
                        className="w-full text-sm text-destructive"
                      >
                        {sizeErrors[i]!.stock}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <Field
            label="In stock"
            htmlFor={ids.stock}
            hint="Leave empty for unlimited."
            error={show(stockError)}
          >
            <input
              id={ids.stock}
              inputMode="numeric"
              value={oneSizeStock}
              onChange={(e) => setOneSizeStock(e.target.value)}
              placeholder="∞"
              aria-label="In stock"
              aria-invalid={Boolean(show(stockError))}
              aria-describedby={`${ids.stock}-hint${show(stockError) ? ` ${ids.stock}-error` : ""}`}
              className={cn(fieldClass, "w-28 text-right")}
            />
          </Field>
        )}
      </div>

      <div className="mt-5 space-y-5 rounded-xl border border-border bg-card p-5">
        <Field label="Photo (optional)" hint="Upload now or add it later from the product's page.">
          <NewProductPhoto value={photo} onChange={setPhoto} />
        </Field>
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
