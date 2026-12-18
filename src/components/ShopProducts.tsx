import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Search, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { ProductImage } from "@/components/ProductImage";
import { QuantityStepper } from "@/components/QuantityStepper";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useCart } from "@/lib/cart";
import { formatMoney } from "@/lib/checkout";
import { useCatalog, type Product } from "@/lib/catalog";
import {
  defaultStyleProduct,
  groupByStyle,
  productLabel,
  productRouteId,
  type ShopStyle,
} from "@/lib/catalog-core";
import { cn } from "@/lib/utils";
import { SHOP_SEARCH_MAX_LENGTH } from "@/lib/shopify-core";

export function Products({
  initialSearch,
  onSearch,
}: {
  initialSearch: string;
  onSearch: (query: string) => void;
}) {
  const [search, setSearch] = useState(initialSearch);
  const [submittedSearch, setSubmittedSearch] = useState(initialSearch);
  const [previousSearch, setPreviousSearch] = useState(initialSearch);
  if (previousSearch !== initialSearch) {
    setPreviousSearch(initialSearch);
    setSearch(initialSearch);
    setSubmittedSearch(initialSearch);
  }
  const { data, isPending, isFetching, isError, refetch } = useCatalog(submittedSearch);
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [retrying, setRetrying] = useState(false);
  const styles = groupByStyle(data ?? []);
  const errorMessage = submittedSearch
    ? "The shop couldn't search right now. Try again."
    : "The shop couldn't load right now. Try again.";
  const status =
    isPending || isFetching
      ? submittedSearch
        ? `Searching products for "${submittedSearch}".`
        : "Loading products."
      : isError
        ? errorMessage
        : submittedSearch
          ? `${styles.length} ${styles.length === 1 ? "product" : "products"} found for "${submittedSearch}".`
          : `${styles.length} products available to browse.`;
  async function retry(event: React.MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    const hadFocus = document.activeElement === button;
    setRetrying(true);
    const result = await refetch();
    const focusStayed =
      document.activeElement === button || (hadFocus && document.activeElement === document.body);
    setRetrying(false);
    if (!result.isError && focusStayed) {
      heading.current?.focus();
    }
  }
  return (
    <>
      <h3
        ref={heading}
        tabIndex={-1}
        className="sr-only focus:not-sr-only focus:mb-4 focus:rounded-md focus:ring-2 focus:ring-ring"
      >
        Shop products
      </h3>
      <search aria-label="Shop products">
        <form
          className="mb-6"
          onSubmit={(event) => {
            event.preventDefault();
            const query = search.trim();
            setSearch(query);
            if (query === submittedSearch) void refetch();
            else setSubmittedSearch(query);
            onSearch(query);
          }}
        >
          <label htmlFor={searchId} className="mb-2 block text-sm font-semibold">
            Search products
          </label>
          <div className="flex flex-wrap gap-3">
            <input
              ref={searchInput}
              id={searchId}
              name="q"
              type="search"
              maxLength={SHOP_SEARCH_MAX_LENGTH}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-11 min-w-0 flex-[1_1_16rem] rounded-md border border-border bg-background px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <button type="submit" className="btn-copper">
              <Search className="size-4" aria-hidden="true" /> Search
            </button>
            <button
              type="button"
              className="btn-outline"
              onClick={() => {
                setSearch("");
                setSubmittedSearch("");
                onSearch("");
                searchInput.current?.focus();
              }}
            >
              Clear search
            </button>
          </div>
        </form>
      </search>
      <p role="status" aria-atomic="true" className="mb-6 text-sm text-muted-foreground">
        {status}
      </p>
      <div aria-busy={isFetching}>
        {isPending && !retrying ? (
          <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <li key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-accent" />
            ))}
          </ul>
        ) : isError || retrying ? (
          <div className="rounded-xl border border-border p-8 text-center">
            <p className="text-lg">{errorMessage}</p>
            <button
              type="button"
              onClick={retry}
              className="btn-copper mt-4"
              disabled={isFetching || retrying}
            >
              Try again
            </button>
          </div>
        ) : !data || data.length === 0 ? (
          <p className="rounded-xl border border-border p-8 text-center text-lg text-muted-foreground">
            {submittedSearch
              ? "No matching products. Try another search or clear your search to browse all products."
              : "New gear is coming soon. Check back shortly!"}
          </p>
        ) : (
          <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {styles.map((style) => (
              <li key={style.key}>
                <StyleCard style={style} shopSearch={submittedSearch} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** One shop card per style: picks a color, then shows that color's sizes. */
export function StyleCard({
  style,
  detail = false,
  initialColor,
  shopSearch = "",
}: {
  style: ShopStyle;
  detail?: boolean;
  initialColor?: string | undefined;
  shopSearch?: string;
}) {
  const first = defaultStyleProduct(style, initialColor);
  const [productId, setProductId] = useState(
    detail && initialColor && !style.products.some((p) => p.color === initialColor) ? "" : first.id,
  );
  const selectionRequired = detail && !style.products.some((p) => p.id === productId);
  const [showColorPicker, setShowColorPicker] = useState(style.products.length > 1);
  if (!showColorPicker && (style.products.length > 1 || selectionRequired))
    setShowColorPicker(true);
  const product = style.products.find((p) => p.id === productId) ?? first;
  const picker = showColorPicker ? (
    <ColorPicker
      style={style}
      selected={selectionRequired ? "" : product.id}
      onSelect={setProductId}
    />
  ) : null;
  return (
    <ProductCard
      product={product}
      colorPicker={picker}
      detail={detail}
      shopSearch={shopSearch}
      selectionRequired={selectionRequired}
    />
  );
}

function ColorPicker({
  style,
  selected,
  onSelect,
}: {
  style: ShopStyle;
  selected: string;
  onSelect: (productId: string) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  const focusedColor = useRef<string | null>(null);
  const restoringFocus = useRef(false);
  useEffect(() => {
    if (focusedColor.current && !style.products.some((p) => p.id === focusedColor.current)) {
      focusedColor.current = null;
      if (document.activeElement === document.body) {
        restoringFocus.current = true;
        group.current?.querySelector<HTMLButtonElement>('[role="radio"]')?.focus();
        restoringFocus.current = false;
      }
    }
  }, [style.products]);
  const current = style.products.find((p) => p.id === selected);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm font-semibold">
        Color
        {current?.color ? (
          <span className="font-normal text-muted-foreground">: {current.color}</span>
        ) : null}
      </p>
      <RadioGroup
        ref={group}
        aria-label={`${style.name} color`}
        value={selected}
        onValueChange={(value) => {
          if (!restoringFocus.current) onSelect(value);
        }}
        className="flex flex-wrap gap-2"
      >
        {style.products.map((p, i) => {
          const name = p.color ?? `Option ${i + 1}`;
          const active = p.id === selected;
          return (
            <RadioGroupItem key={p.id} value={p.id} asChild>
              <button
                type="button"
                onFocus={() => {
                  focusedColor.current = p.id;
                }}
                onBlur={() => {
                  focusedColor.current = null;
                }}
                aria-label={p.soldOut ? `${name} (sold out)` : name}
                title={p.soldOut ? `${name} (sold out)` : name}
                className={cn(
                  "relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active ? "border-copper" : "border-border hover:border-muted-foreground",
                )}
              >
                {p.colorHex ? (
                  <span
                    aria-hidden="true"
                    className="size-7 rounded-full border border-foreground/40"
                    style={{ backgroundColor: p.colorHex }}
                  />
                ) : (
                  <span aria-hidden="true" className="px-3 text-sm font-semibold">
                    {name}
                  </span>
                )}
                {p.soldOut && (
                  <span
                    aria-hidden="true"
                    className="absolute h-0.5 w-9 rotate-45 rounded bg-muted-foreground"
                  />
                )}
              </button>
            </RadioGroupItem>
          );
        })}
      </RadioGroup>
    </div>
  );
}

function ProductCard({
  product,
  colorPicker,
  detail,
  shopSearch,
  selectionRequired,
}: {
  product: Product;
  colorPicker?: ReactNode;
  detail: boolean;
  shopSearch: string;
  selectionRequired: boolean;
}) {
  const { add, setOpen } = useCart();
  const selectId = useId();
  const firstAvailable = product.variants?.find((v) => !v.soldOut) ?? product.variants?.[0];
  const firstOptions = Object.fromEntries(
    firstAvailable?.options?.map(({ name, value }) => [name, value]) ?? [],
  );
  // Each option's values in Shopify's order; option names follow their first appearance.
  const optionValues = new Map<string, string[]>();
  for (const option of product.variants?.flatMap((v) => v.options ?? []) ?? []) {
    const values = optionValues.get(option.name) ?? [];
    if (!values.includes(option.value)) values.push(option.value);
    optionValues.set(option.name, values);
  }
  const optionNames = [...optionValues.keys()];
  const [previousId, setPreviousId] = useState(product.id);
  const [priceId, setPriceId] = useState(firstAvailable?.priceId ?? product.priceId ?? "");
  const [selections, setSelections] = useState<Record<string, string>>(firstOptions);
  const [qty, setQty] = useState(1);
  // Reset the purchase options without remounting the focused color radio.
  if (previousId !== product.id) {
    setPreviousId(product.id);
    setPriceId(firstAvailable?.priceId ?? product.priceId ?? "");
    setSelections(firstOptions);
    setQty(1);
  }
  // A refreshed catalog can rename or drop a choice; ask again instead of picking another variant.
  const missing = optionNames.filter(
    (name) => !optionValues.get(name)!.includes(selections[name] ?? ""),
  );
  const variant = product.variants?.find((v) =>
    optionNames.length
      ? optionNames.every((name) =>
          v.options?.some((option) => option.name === name && option.value === selections[name]),
        )
      : v.priceId === priceId,
  );
  const allSoldOut =
    product.soldOut ||
    (product.variants?.length ? product.variants.every((v) => v.soldOut) : false);
  const unavailable = Boolean(product.variants?.length && !variant);
  const soldOut = selectionRequired || allSoldOut || Boolean(variant?.soldOut) || unavailable;
  const purchaseId = product.variants?.length ? (variant?.priceId ?? "") : (product.priceId ?? "");
  const optionLabel = product.optionLabel ?? "Size";
  const selectionLabel = optionNames.length
    ? optionNames
        .map((name) => `${name}: ${missing.includes(name) ? "not selected" : selections[name]}`)
        .join(", ")
    : variant
      ? `${optionLabel}: ${variant.label}`
      : "";
  const availability = selectionRequired
    ? "The selected color is no longer available. Choose a color to continue."
    : missing.length
      ? `Choose ${missing.join(" and ")}.`
      : unavailable
        ? "This combination is unavailable. Choose different options."
        : soldOut
          ? "Sold out"
          : "Available";
  const blockedLabel = selectionRequired
    ? "Choose color"
    : missing.length
      ? "Choose options"
      : unavailable
        ? "Unavailable"
        : "Sold out";
  const availabilityId = `${selectId}-availability`;
  const label = variant ? `${productLabel(product)}, ${selectionLabel}` : productLabel(product);
  const price = variant?.price ?? product.price;
  const regularPrice = product.variants?.length ? variant?.compareAtPrice : product.compareAtPrice;
  const onSale =
    !unavailable &&
    regularPrice !== undefined &&
    Number.isSafeInteger(regularPrice) &&
    regularPrice > 0 &&
    regularPrice > price;
  const priceText = onSale
    ? `Sale price ${formatMoney(price, product.currency)}, regular price ${formatMoney(regularPrice, product.currency)}`
    : formatMoney(price, product.currency);

  function addToCart() {
    if (!purchaseId || soldOut) {
      toast.error("Please select an available product option.");
      return;
    }
    add({
      productId: product.id,
      priceId: purchaseId,
      variantLabel: variant?.label,
      quantity: qty,
    });
    toast.success(`Added ${qty} × ${label} to your cart`, {
      action: { label: "View cart", onClick: () => setOpen(true) },
    });
    setQty(1);
  }
  const image = (
    <ProductImage
      src={product.image}
      alt={productLabel(product)}
      loading={detail ? "eager" : "lazy"}
      className="aspect-square w-full"
    />
  );
  const destination = {
    to: "/shop/$productId" as const,
    params: { productId: productRouteId(product) },
    search: {
      ...(product.color ? { color: product.color } : {}),
      ...(shopSearch ? { q: shopSearch } : {}),
    },
  };
  return (
    <article
      className={cn(
        "overflow-hidden rounded-xl border border-border bg-card",
        detail ? "grid items-start md:grid-cols-2" : "flex h-full flex-col",
      )}
    >
      <div className="relative">
        {detail ? (
          image
        ) : (
          <Link
            {...destination}
            className="block rounded-t-xl focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring"
          >
            {image}
          </Link>
        )}
        {allSoldOut && (
          <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-foreground px-3 py-1 text-xs font-bold uppercase text-background">
            Sold out
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-6">
        <div>
          {detail ? (
            <h1 tabIndex={-1} className="scroll-mt-24 text-4xl font-bold uppercase sm:text-5xl">
              {product.name}
            </h1>
          ) : (
            <h3 className="text-2xl font-bold uppercase">
              <Link
                {...destination}
                className="rounded underline decoration-1 underline-offset-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {product.name}
              </Link>
            </h3>
          )}
          <p className="mt-1 text-lg font-semibold text-copper">
            {onSale ? (
              <>
                <span className="sr-only">Sale price </span>
                {formatMoney(price, product.currency)}
                <span className="sr-only">, regular price </span>{" "}
                <s className="text-foreground">{formatMoney(regularPrice, product.currency)}</s>
              </>
            ) : (
              <>
                {unavailable ? "From " : ""}
                {priceText}
              </>
            )}
          </p>
          <p className={cn("mt-2 text-muted-foreground", detail && "whitespace-pre-line")}>
            {product.description}
          </p>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          {colorPicker}
          {optionNames.length ? (
            optionNames.map((name, index) => {
              const id = `${selectId}-${index}`;
              const unselected = missing.includes(name);
              return (
                <div key={name} className="flex flex-col gap-1.5">
                  <label htmlFor={id} className="text-sm font-semibold">
                    {name}
                  </label>
                  <select
                    id={id}
                    value={unselected ? "" : selections[name]}
                    aria-describedby={availabilityId}
                    onChange={(event) =>
                      setSelections((current) => ({ ...current, [name]: event.target.value }))
                    }
                    className="h-11 rounded-md border border-border bg-background px-3 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {unselected && (
                      <option value="" disabled>
                        Choose {name}
                      </option>
                    )}
                    {optionValues.get(name)!.map((value) => {
                      // Choices still to be made don't rule anything out yet.
                      const matches = product.variants?.filter((v) =>
                        optionNames.every(
                          (optionName) =>
                            (optionName !== name && missing.includes(optionName)) ||
                            v.options?.some(
                              (option) =>
                                option.name === optionName &&
                                option.value ===
                                  (optionName === name ? value : selections[optionName]),
                            ),
                        ),
                      );
                      const status = !matches?.length
                        ? " — unavailable"
                        : matches.every((v) => v.soldOut)
                          ? " — sold out"
                          : "";
                      return (
                        <option key={value} value={value}>
                          {value}
                          {status}
                        </option>
                      );
                    })}
                  </select>
                </div>
              );
            })
          ) : product.variants?.length ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={selectId} className="text-sm font-semibold">
                {optionLabel}
              </label>
              <select
                id={selectId}
                value={priceId}
                aria-describedby={availabilityId}
                onChange={(e) => setPriceId(e.target.value)}
                className="h-11 rounded-md border border-border bg-background px-3 font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {product.variants.map((v) => (
                  <option key={v.priceId} value={v.priceId}>
                    {v.label}
                    {v.soldOut ? " — sold out" : ""}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <p
            id={availabilityId}
            role="status"
            aria-atomic="true"
            className="text-sm text-muted-foreground"
          >
            <span className="sr-only">
              {selectionLabel}
              {selectionLabel ? ". " : ""}
              {unavailable ? "No price for this combination. " : `${priceText}. `}
            </span>
            {availability}
          </p>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${selectId}-quantity`} className="text-sm font-semibold">
              Quantity
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <QuantityStepper
                id={`${selectId}-quantity`}
                value={qty}
                onChange={setQty}
                label={label}
                disabled={soldOut}
              />
              <button
                type="button"
                onClick={addToCart}
                disabled={soldOut}
                className="btn-copper min-w-36 flex-1 justify-center whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50"
              >
                {soldOut ? (
                  blockedLabel
                ) : (
                  <>
                    <ShoppingCart className="size-4" aria-hidden="true" /> Add to cart
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
