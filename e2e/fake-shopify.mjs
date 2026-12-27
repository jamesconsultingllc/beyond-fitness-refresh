// Stands in for the Shopify Storefront API while the E2E tests run. It is loaded into the
// dev server's Node process only (see playwright.config.ts); nothing in the app imports it.
// Every product here is made up. No request reaches Shopify.
const realFetch = globalThis.fetch;
const pageInfo = { hasNextPage: false, endCursor: null };

const colors = ["Sand", "Slate", "Moss", "Clay"];
const product = (id, title, category, price) => ({
  id: `gid://shopify/Product/${id}`,
  title,
  description: "Made-up product for testing.",
  updatedAt: "2026-01-01T00:00:00Z",
  category: {
    id: `gid://shopify/TaxonomyCategory/${category.id}`,
    name: category.name,
  },
  featuredImage: null,
  variants: {
    nodes: [
      {
        id: `gid://shopify/ProductVariant/${id}`,
        availableForSale: id % 9 !== 0,
        price: { amount: `${price}.00`, currencyCode: "USD" },
        selectedOptions: [{ name: "Title", value: "Default Title" }],
        image: null,
      },
    ],
    pageInfo,
  },
});

const bands = { id: "test-1", name: "Accessories" };
const tees = { id: "test-2", name: "Shirts" };
const products = [
  ...Array.from({ length: 26 }, (_, i) =>
    product(i + 1, `${colors[i % 4]} Training Band ${i + 1}`, bands, 12 + (i % 5)),
  ),
  ...Array.from({ length: 14 }, (_, i) =>
    product(i + 27, `${colors[i % 4]} Workout Tee ${i + 1}`, tees, 24 + (i % 3)),
  ),
];

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (!url.hostname.endsWith(".myshopify.com")) return realFetch(input, init);
  const { variables } = JSON.parse(String(init?.body));
  // The search "outage" plays a Shopify failure.
  if (variables.query === "outage") return new Response(null, { status: 503 });
  const search = variables.query?.toLowerCase();
  const nodes = search
    ? products.filter((item) => item.title.toLowerCase().includes(search))
    : products;
  return Response.json({ data: { products: { nodes, pageInfo } } });
};
