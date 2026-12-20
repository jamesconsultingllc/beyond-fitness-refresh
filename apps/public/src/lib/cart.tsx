import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useCatalog, type Product, type ProductVariant } from "./catalog";
import { MAX_QTY_PER_LINE } from "@bpf/shared/site";

export type CartLine = {
  productId: string;
  priceId: string;
  variantLabel?: string | undefined;
  quantity: number;
};

// Do not carry Stripe Price IDs into the new Shopify cart.
const STORAGE_KEY = "bpf-shopify-cart-v1";

const clampQty = (n: number) => Math.max(1, Math.min(MAX_QTY_PER_LINE, Math.floor(n)));

/** Finds the catalog entry a cart line points at, or null if it no longer exists. */
export function resolveLine(line: CartLine, catalog: readonly Product[]) {
  const product = catalog.find((p) => p.id === line.productId);
  if (!product) return null;
  const variant: ProductVariant | undefined = product.variants?.find(
    (v) => v.priceId === line.priceId,
  );
  if (product.variants?.length ? !variant : product.priceId !== line.priceId) return null;
  return {
    product,
    variant,
    /** Display unit price in cents. */
    unitPrice: variant?.price ?? product.price,
    soldOut: Boolean(product.soldOut || variant?.soldOut),
  };
}

/** Adds a line, merging with an existing line for the same price and capping the quantity. */
export function addLine(lines: CartLine[], line: CartLine): CartLine[] {
  const existing = lines.find((l) => l.priceId === line.priceId);
  if (!existing) return [...lines, { ...line, quantity: clampQty(line.quantity) }];
  return lines.map((l) =>
    l.priceId === line.priceId ? { ...l, quantity: clampQty(l.quantity + line.quantity) } : l,
  );
}

export function setLineQuantity(lines: CartLine[], priceId: string, quantity: number): CartLine[] {
  return lines.map((l) => (l.priceId === priceId ? { ...l, quantity: clampQty(quantity) } : l));
}

export function removeLine(lines: CartLine[], priceId: string): CartLine[] {
  return lines.filter((l) => l.priceId !== priceId);
}

/** Display subtotal in cents, priced from the catalog (never from stored data). */
export function cartSubtotal(lines: CartLine[], catalog: readonly Product[]): number {
  return lines.reduce((sum, l) => {
    const r = resolveLine(l, catalog);
    return r ? sum + r.unitPrice * l.quantity : sum;
  }, 0);
}

/** Keeps only well-formed lines that still exist in the catalog. */
export function sanitizeLines(raw: unknown, catalog?: readonly Product[]): CartLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((l): CartLine[] => {
    if (!l || typeof l !== "object") return [];
    const { productId, priceId, variantLabel, quantity } = l as Record<string, unknown>;
    if (
      typeof productId !== "string" ||
      typeof priceId !== "string" ||
      typeof quantity !== "number"
    )
      return [];
    const line: CartLine = {
      productId,
      priceId,
      variantLabel: typeof variantLabel === "string" ? variantLabel : undefined,
      quantity: clampQty(quantity),
    };
    // Without a catalog yet, keep well-formed lines; they're checked once it loads.
    return !catalog || resolveLine(line, catalog) ? [line] : [];
  });
}

type CartContextValue = {
  lines: CartLine[];
  /** Resolves a line against the current catalog (null while loading or if it's gone). */
  resolve: (line: CartLine) => ReturnType<typeof resolveLine>;
  count: number;
  subtotal: number;
  currency: string;
  ready: boolean;
  catalogError: boolean;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  add: (line: CartLine) => void;
  setQuantity: (priceId: string, quantity: number) => void;
  remove: (priceId: string) => void;
  clear: () => void;
  returnFocus: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const { data: catalog, isError } = useCatalog();
  const opener = useRef<HTMLElement | null>(null);
  const setOpen = useCallback((open: boolean) => {
    if (open && document.activeElement instanceof HTMLElement) {
      opener.current = document.activeElement;
    }
    setIsOpen(open);
  }, []);
  const returnFocus = useCallback(() => {
    const target = opener.current?.isConnected
      ? opener.current
      : document.getElementById("cart-button");
    target?.focus();
  }, []);

  // Read storage only on the client, after hydration, so SSR markup matches.
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) setLines(sanitizeLines(JSON.parse(stored)));
    } catch {
      // Storage unavailable or corrupt: start with an empty cart.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // Private mode or quota exceeded: the cart still works for this visit.
    }
  }, [lines, hydrated]);

  const add = useCallback((line: CartLine) => setLines((ls) => addLine(ls, line)), []);
  const setQuantity = useCallback(
    (priceId: string, q: number) => setLines((ls) => setLineQuantity(ls, priceId, q)),
    [],
  );
  const remove = useCallback((priceId: string) => setLines((ls) => removeLine(ls, priceId)), []);
  const clear = useCallback(() => setLines([]), []);

  const resolve = useCallback(
    (line: CartLine) => (catalog ? resolveLine(line, catalog) : null),
    [catalog],
  );

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      resolve,
      count: lines.reduce((n, l) => n + l.quantity, 0),
      subtotal: catalog ? cartSubtotal(lines, catalog) : 0,
      currency: catalog?.[0]?.currency ?? "USD",
      ready: hydrated && !!catalog && !isError,
      catalogError: isError,
      isOpen,
      setOpen,
      add,
      setQuantity,
      remove,
      clear,
      returnFocus,
    }),
    [
      lines,
      resolve,
      catalog,
      hydrated,
      isError,
      isOpen,
      setOpen,
      add,
      setQuantity,
      remove,
      clear,
      returnFocus,
    ],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
