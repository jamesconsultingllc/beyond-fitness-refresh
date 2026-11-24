import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { ExternalLink, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { PageHero } from "@/components/PageHero";
import { ProductImage } from "@/components/ProductImage";
import { QuantityStepper } from "@/components/QuantityStepper";
import { useCart } from "@/lib/cart";
import { formatMoney } from "@/lib/checkout";
import { catalogQuery, useCatalog, type Product } from "@/lib/catalog";
import { site } from "@/lib/site";

export const Route = createFileRoute("/shop")({
  // Server-render with the catalog; a Stripe failure shows the error state below, not a crash.
  loader: ({ context }) => context.queryClient.prefetchQuery(catalogQuery),
  head: () => ({
    meta: [
      { title: "Shop | Beyond Physical Fitness" },
      { name: "description", content: "Shop Beyond Physical Fitness gear and nutrition products." },
      { property: "og:title", content: "Shop | Beyond Physical Fitness" },
      {
        property: "og:description",
        content: "Shop Beyond Physical Fitness gear and nutrition products.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Shop,
});

function Shop() {
  return (
    <>
      <PageHero
        eyebrow="Shop"
        title="The BPF store"
        intro="Gear and essentials to fuel your training."
      />
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6" aria-labelledby="products-heading">
        <h2 id="products-heading" className="sr-only">
          Products
        </h2>
        <Products />
      </section>
      <section className="mx-auto max-w-7xl px-4 pb-20 sm:px-6" aria-labelledby="nutrition-heading">
        <div className="flex flex-col items-start justify-between gap-6 rounded-xl border border-border bg-accent p-8 md:flex-row md:items-center">
          <div>
            <h2 id="nutrition-heading" className="text-3xl font-bold uppercase">
              Looking for nutrition?
            </h2>
            <p className="mt-2 text-muted-foreground">
              Shakes, supplements and more from our Herbalife nutrition line.
            </p>
          </div>
          <a
            href={site.nutrition}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline shrink-0"
          >
            Shop nutrition <ExternalLink className="size-4" aria-hidden="true" />
            <span className="sr-only"> on Herbalife (opens in new tab)</span>
          </a>
        </div>
      </section>
    </>
  );
}

function Products() {
  const { data, isPending, isError, refetch } = useCatalog();
  if (isPending) {
    return (
      <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-accent" />
        ))}
      </ul>
    );
  }
  if (isError) {
    return (
      <div className="rounded-xl border border-border p-8 text-center">
        <p className="text-lg">The shop couldn't load right now.</p>
        <button type="button" onClick={() => refetch()} className="btn-copper mt-4">
          Try again
        </button>
      </div>
    );
  }
  if (!data.length) {
    return (
      <p className="rounded-xl border border-border p-8 text-center text-lg text-muted-foreground">
        New gear is coming soon. Check back shortly!
      </p>
    );
  }
  return (
    <ul className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
      {data.map((p) => (
        <li key={p.id}>
          <ProductCard product={p} />
        </li>
      ))}
    </ul>
  );
}

function ProductCard({ product }: { product: Product }) {
  const { add, setOpen } = useCart();
  const selectId = useId();
  const firstAvailable = product.variants?.find((v) => !v.soldOut) ?? product.variants?.[0];
  const [priceId, setPriceId] = useState(firstAvailable?.priceId ?? product.priceId ?? "");
  const [qty, setQty] = useState(1);

  const variant = product.variants?.find((v) => v.priceId === priceId);
  const allSoldOut =
    product.soldOut ||
    (product.variants?.length ? product.variants.every((v) => v.soldOut) : false);
  const soldOut = allSoldOut || Boolean(variant?.soldOut);
  const label = variant ? `${product.name}, size ${variant.label}` : product.name;

  function addToCart() {
    add({ productId: product.id, priceId, variantLabel: variant?.label, quantity: qty });
    toast.success(`Added ${qty} × ${label} to your cart`, {
      action: { label: "View cart", onClick: () => setOpen(true) },
    });
    setQty(1);
  }

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="relative">
        <ProductImage src={product.image} alt={product.name} className="aspect-square w-full" />
        {allSoldOut && (
          <span className="absolute left-4 top-4 rounded-full bg-foreground px-3 py-1 text-xs font-bold uppercase text-background">
            Sold out
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-4 p-6">
        <div>
          <h3 className="text-2xl font-bold uppercase">{product.name}</h3>
          <p className="mt-1 text-lg font-semibold text-copper">
            {formatMoney(variant?.price ?? product.price)}
          </p>
          <p className="mt-2 text-muted-foreground">{product.description}</p>
        </div>
        <div className="mt-auto flex flex-col gap-4">
          {product.variants?.length ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={selectId} className="text-sm font-semibold">
                Size
              </label>
              <select
                id={selectId}
                value={priceId}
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
          <div className="flex flex-wrap items-center gap-3">
            <QuantityStepper value={qty} onChange={setQty} label={label} disabled={soldOut} />
            <button
              type="button"
              onClick={addToCart}
              disabled={soldOut}
              className="btn-copper flex-1 justify-center disabled:cursor-not-allowed disabled:opacity-50"
            >
              {soldOut ? (
                "Sold out"
              ) : (
                <>
                  <ShoppingCart className="size-4" aria-hidden="true" /> Add to cart
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
