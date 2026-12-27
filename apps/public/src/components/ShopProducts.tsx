import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
} from "@bpf/ui/ui/pagination";
import { ProductImage } from "@bpf/ui/ProductImage";
import { QuantityStepper } from "./QuantityStepper";
import { RadioGroup, RadioGroupItem } from "@bpf/ui/ui/radio-group";
import { useCart } from "../lib/cart";
import { formatMoney } from "../lib/checkout";
import { useCatalog, type Product } from "../lib/catalog";
import {
  defaultStyleProduct,
  groupByStyle,
  productLabel,
  productRouteId,
  reconcileCatalogRows,
  type ShopStyle,
} from "@bpf/shared/catalog-core";
import { cn } from "@bpf/shared/utils";
import { pageItems, paginate } from "@bpf/shared/paging";
import { SHOP_SEARCH_MAX_LENGTH, type ShopFilters } from "@bpf/shared/shopify-core";

function catalogCategories(products: readonly Product[]) {
  const categories = new Map<string, string>();
  const labels = new Set(["All products"]);
  const duplicates = new Set<string>();
  for (const { category } of products) {
    if (!category || categories.has(category.id)) continue;
    categories.set(category.id, category.name);
    if (labels.has(category.name)) duplicates.add(category.name);
    labels.add(category.name);
  }
  return Array.from(categories, ([id, label]) => {
    const value = id.replace(/^gid:\/\/shopify\/TaxonomyCategory\//, "");
    return { id, value, name: duplicates.has(label) ? `${label} (${value})` : label };
  }).sort((a, b) => a.name.localeCompare(b.name, "en"));
}

function shopFilters(q: string, category?: string, page = 1): ShopFilters {
  return { ...(q ? { q } : {}), ...(category ? { category } : {}), ...(page > 1 ? { page } : {}) };
}

export function Products({
  filters,
  onSearch,
}: {
  filters: ShopFilters;
  onSearch: (filters: ShopFilters) => void;
}) {
  const submittedSearch = filters.q ?? "";
  const [search, setSearch] = useState(submittedSearch);
  const [previousSearch, setPreviousSearch] = useState(submittedSearch);
  if (previousSearch !== submittedSearch) {
    setPreviousSearch(submittedSearch);
    setSearch(submittedSearch);
  }
  const catalog = useCatalog();
  const results = useCatalog(submittedSearch);
  // Don't briefly show unfiltered search results while restoring a category from the URL.
  const needsCatalog = Boolean(filters.category && !catalog.data);
  const { data, isPending, isFetching, isError, refetch } = needsCatalog ? catalog : results;
  const searchId = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const focusedCategory = useRef<HTMLInputElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [retrying, setRetrying] = useState(false);
  const categories = catalogCategories(catalog.data ?? []);
  const showCategories = categories.length > 1;
  const category = showCategories
    ? categories.find((item) => item.value === filters.category)
    : undefined;
  const activeCategory = needsCatalog ? filters.category : category?.value;
  const options = [{ value: "", name: "All products" }, ...categories];
  const rows =
    submittedSearch && catalog.data
      ? reconcileCatalogRows(data ?? [], catalog.data, "cached")
      : (data ?? []);
  const styles = groupByStyle(rows).filter(
    (style) => !category || style.products[0]?.category?.id === category.id,
  );
  const { items, page, pageCount, first, last } = paginate(styles, filters.page);
  const shopSearch = shopFilters(submittedSearch, activeCategory, page);
  // Set by a page link, so that Back and Forward leave focus and scroll to the browser.
  const pageRequested = useRef(false);
  const grid = cn(
    "grid gap-8 sm:grid-cols-2",
    showCategories ? "xl:grid-cols-3" : "lg:grid-cols-3",
  );
  const total = `${styles.length} ${styles.length === 1 ? "product" : "products"}`;
  const shown = first === last ? `${last}` : `${first} to ${last}`;
  const count = pageCount > 1 ? `Showing ${shown} of ${total}` : total;
  const inCategory = category ? ` in ${category.name}` : "";
  const searching = submittedSearch && !needsCatalog;
  const errorMessage = searching
    ? "The shop couldn't search right now. Try again."
    : "The shop couldn't load right now. Try again.";
  const status =
    isPending || isFetching
      ? searching
        ? `Searching products for "${submittedSearch}".`
        : "Loading products."
      : isError
        ? errorMessage
        : submittedSearch
          ? `${count} found for "${submittedSearch}"${inCategory}.`
          : `${count}${inCategory} available to browse.`;
  useEffect(() => {
    if (focusedCategory.current && !focusedCategory.current.isConnected) {
      focusedCategory.current = null;
      if (document.activeElement === document.body) searchInput.current?.focus();
    }
  }, [catalog.data]);

  function showTop() {
    heading.current?.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    heading.current?.scrollIntoView({ behavior: still ? "instant" : "smooth", block: "start" });
  }
  useEffect(() => {
    if (!pageRequested.current) return;
    pageRequested.current = false;
    showTop();
  }, [filters.page]);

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
      {/* Shown only while focused, above the form: taking up no space means losing focus can't
          move the controls out from under the pointer in the middle of a click. */}
      <h3
        ref={heading}
        tabIndex={-1}
        className="pointer-events-none absolute -mt-2 -translate-y-full scroll-mt-24 opacity-0 focus:opacity-100 focus:outline-foreground"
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
            onSearch(shopFilters(query, activeCategory));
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
                onSearch(shopFilters("", activeCategory));
                searchInput.current?.focus();
              }}
            >
              Clear search
            </button>
          </div>
        </form>
      </search>
      <div
        className={
          showCategories
            ? "grid grid-cols-1 gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8"
            : undefined
        }
      >
        {showCategories && (
          <fieldset className="min-w-0">
            <legend className="text-sm font-semibold lg:mb-2">Categories</legend>
            <div className="flex flex-wrap gap-x-4 lg:flex-col">
              {options.map(({ value, name }) => (
                <label
                  key={value}
                  className="flex min-h-11 min-w-0 cursor-pointer items-center gap-2 text-sm text-foreground hover:underline has-checked:font-semibold"
                >
                  <input
                    type="radio"
                    name={`${searchId}-category`}
                    value={value}
                    checked={value === (activeCategory ?? "")}
                    onFocus={(event) => {
                      focusedCategory.current = event.currentTarget;
                    }}
                    onBlur={() => {
                      focusedCategory.current = null;
                    }}
                    onChange={() => onSearch(shopFilters(submittedSearch, value))}
                    className="size-4 shrink-0 scroll-mt-24 accent-copper focus-visible:outline-foreground"
                  />
                  <span className="wrap-anywhere">{name}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="min-w-0">
          <p
            role="status"
            aria-atomic="true"
            className="mb-6 wrap-anywhere text-sm text-muted-foreground"
          >
            {status}
          </p>
          <div aria-busy={isFetching}>
            {isPending && !retrying ? (
              <ul className={grid}>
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
            ) : styles.length === 0 ? (
              <p className="rounded-xl border border-border p-8 text-center text-lg text-muted-foreground">
                {category
                  ? "No matching products in this category. Choose All products or try a different search."
                  : submittedSearch
                    ? "No matching products. Try another search or clear your search to browse all products."
                    : "New gear is coming soon. Check back shortly!"}
              </p>
            ) : (
              <ul className={grid}>
                {items.map((style) => (
                  <li key={style.key}>
                    <StyleCard style={style} shopSearch={shopSearch} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          {pageCount > 1 && !isPending && !isError && !retrying && (
            <ProductPages
              page={page}
              pageCount={pageCount}
              search={(target) => shopFilters(submittedSearch, activeCategory, target)}
              onPage={(target) => {
                // The URL can hold another number for the page shown, such as one past the end.
                if (target === (filters.page ?? 1)) showTop();
                else pageRequested.current = true;
              }}
            />
          )}
        </div>
      </div>
    </>
  );
}

const pageControl =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md px-2 text-sm";
const pageLink = `${pageControl} border border-border hover:bg-accent`;

function ProductPages({
  page,
  pageCount,
  search,
  onPage,
}: {
  page: number;
  pageCount: number;
  search: (page: number) => ShopFilters;
  onPage: (page: number) => void;
}) {
  const link = (target: number, name: string, className: string, children: ReactNode) => (
    <Link
      to="/shop"
      search={search(target)}
      resetScroll={false}
      // Without an exact match the router also marks page 1 as current on every page.
      activeOptions={{ exact: true }}
      aria-label={name}
      aria-current={target === page ? "page" : undefined}
      className={className}
      onClick={(event) => {
        // Modified clicks open a new tab or window and leave this page as it is.
        const modified = event.ctrlKey || event.metaKey || event.shiftKey || event.altKey;
        if (event.button === 0 && !modified) onPage(target);
      }}
    >
      {children}
    </Link>
  );
  const step = (target: number, name: "Previous" | "Next") => {
    const content = (
      <>
        {name === "Previous" && <ChevronLeft className="size-4" aria-hidden="true" />}
        {name}
        {name === "Next" && <ChevronRight className="size-4" aria-hidden="true" />}
      </>
    );
    return target >= 1 && target <= pageCount ? (
      link(target, `${name} page`, `${pageLink} px-3`, content)
    ) : (
      // No border as well as dimmer text, so color isn't the only sign it is unavailable.
      <span
        role="link"
        aria-disabled="true"
        aria-label={`${name} page`}
        className={`${pageControl} px-3 text-muted-foreground`}
      >
        {content}
      </span>
    );
  };
  return (
    <Pagination aria-label="Product pages" className="mt-8">
      <PaginationContent className="flex-col gap-2 sm:flex-row">
        <PaginationItem>{step(page - 1, "Previous")}</PaginationItem>
        <li>
          <ul className="flex flex-wrap items-center justify-center gap-0.5">
            {pageItems(page, pageCount).map((item) =>
              typeof item === "number" ? (
                <PaginationItem key={item}>
                  {link(
                    item,
                    `Page ${item}`,
                    item === page
                      ? `${pageControl} border border-copper bg-copper font-bold text-primary-foreground underline underline-offset-4`
                      : pageLink,
                    item,
                  )}
                </PaginationItem>
              ) : (
                <PaginationItem key={item} aria-hidden="true">
                  <PaginationEllipsis className="h-11 w-6" />
                </PaginationItem>
              ),
            )}
          </ul>
        </li>
        <PaginationItem>{step(page + 1, "Next")}</PaginationItem>
      </PaginationContent>
    </Pagination>
  );
}

/** One shop card per style: picks a color, then shows that color's sizes. */
export function StyleCard({
  style,
  detail = false,
  initialColor,
  shopSearch = {},
}: {
  style: ShopStyle;
  detail?: boolean;
  initialColor?: string | undefined;
  shopSearch?: ShopFilters;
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
  shopSearch: ShopFilters;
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
      ...shopSearch,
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
