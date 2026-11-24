const IMG = "https://img1.wsimg.com/isteam/ip/29020586-335f-44e1-834a-ec220d0bf812";
export const img = (file: string, w = 1200) => `${IMG}/${file}/:/rs=w:${w}`;

export type ProductVariant = {
  /** Shown in the size/option selector, e.g. "M". */
  label: string;
  /** Stripe Price ID for this variant. */
  priceId: string;
  soldOut?: boolean;
};

export type Product = {
  /** URL-safe slug, unique per product. */
  id: string;
  name: string;
  description: string;
  /** Image URL or a path under /public. Falls back to a branded placeholder when omitted. */
  image?: string;
  /** Display price in cents. Stripe is the source of truth at checkout. */
  price: number;
  /** Stripe Price ID for products without variants. */
  priceId?: string;
  variants?: ProductVariant[];
  soldOut?: boolean;
};

/**
 * Store catalog. Price IDs are Stripe test-mode (sandbox) prices; swap in live IDs before launch.
 * The server only accepts Price IDs listed here, and Stripe decides the amount charged.
 */
export const products: Product[] = [
  {
    id: "bpf-tee",
    name: "BPF Training Tee",
    description: "Soft, breathable performance tee with the Beyond Physical Fitness logo.",
    price: 2500,
    variants: [
      { label: "S", priceId: "price_0UfNHTLYESPKnWBq5DC5YZUV" },
      { label: "M", priceId: "price_0UfNHULYESPKnWBqFT0ijkTI" },
      { label: "L", priceId: "price_0UfNHVLYESPKnWBqQ3hXDHwt" },
      { label: "XL", priceId: "price_0UfNHWLYESPKnWBqSJZ2vN0A", soldOut: true },
    ],
  },
  {
    id: "bpf-shaker",
    name: "BPF Shaker Bottle",
    description: "24 oz leak-proof shaker for protein and pre-workout on the go.",
    price: 1500,
    priceId: "price_0UfNHXLYESPKnWBqgtbaPvQ5",
  },
  {
    id: "resistance-bands",
    name: "Resistance Band Set",
    description: "Five-level band set for warm-ups, mobility and at-home strength work.",
    price: 3000,
    priceId: "price_0UfNHYLYESPKnWBqbG8lhhul",
  },
];

/** Most of any single item a customer can put in the cart. */
export const MAX_QTY_PER_LINE = 10;

/** Stripe Checkout settings. IDs are public (not secrets); the Stripe key lives in the Worker env. */
export const checkoutConfig = {
  /** Stripe Shipping Rate IDs offered at checkout, in display order. */
  shippingRateIds: ["shr_0UfNHZLYESPKnWBq61yhMWVC"],
  /** Countries Checkout will ship to. */
  allowedCountries: ["US"] as const,
  /** How long an unpaid Checkout Session stays open (Stripe minimum is 30). */
  sessionTtlMinutes: 30,
};

/**
 * Stock tracking. Stock lives on each Stripe Price's metadata (Stockly's keys:
 * st_remaining_stock_quantity / st_total_stock_quantity); Prices without it are unlimited.
 */
export const inventoryConfig = {
  /**
   * Who deducts stock after a paid order: "app" = our Stripe webhook, "stockly" = the Stockly
   * app (our webhook then leaves stock alone). Never both, or stock is deducted twice.
   */
  tracking: "app" as "app" | "stockly",
  /** Email an alert when an item's remaining stock drops to this or below. */
  lowStockThreshold: 3,
  /** Sender for stock alerts; must be on a Cloudflare Email Routing (sub)domain. */
  alertFrom: "alerts@shop.beyondphysicalfitness.com",
};

export const site = {
  name: "Beyond Physical Fitness",
  phone: "214-455-7851",
  phoneHref: "tel:2144557851",
  email: "beyondphysicalfitness@gmail.com",
  address: "PO Box 382094, Duncanville, Texas 75138",
  trainerize: "https://www.trainerize.me/profile/beyondphysicalfitness/Natasha.Renette/",
  nutrition: "https://beyondphysical.herbalife.com/en-us/u",
  logo: img("BPF%20Logo%20Smaller.jpg", 1400),
  studio: img("Fitness%20Studio%20(2).jpg", 1400),
  aboutHero: img("c9f84ef0c211c96129762915f32da4fa.jpg", 1400),
  natasha: img("af8838354d88df0e18d84b18243aef8e.jpg", 900),
  q: img("4216c8b85a61f7998d2872e24c834c7e.jpg", 900),
  waiver:
    "https://img1.wsimg.com/blobby/go/29020586-335f-44e1-834a-ec220d0bf812/downloads/Liability%20Waiver.pdf?ver=1795476996252",
  intake:
    "https://img1.wsimg.com/blobby/go/29020586-335f-44e1-834a-ec220d0bf812/downloads/e69b459d-65f9-4380-a4f6-90782a467383/BPF%20PT%20Intake%20Form.pdf?ver=1795476996252",
  social: [
    { label: "Facebook", href: "https://www.facebook.com/beyondphysicalfitness" },
    { label: "Instagram", href: "https://www.instagram.com/beyondphysicalfitness" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/natasha-handy-01390a42/" },
    { label: "TikTok", href: "https://www.tiktok.com/@beyondphysicalfitness" },
    { label: "X", href: "https://www.x.com/natasharenette" },
    { label: "Yelp", href: "https://www.yelp.com/biz/beyond-physical-fitness-duncanville" },
  ],
};

export const nav = [
  { to: "/", label: "Home" },
  { to: "/about", label: "About" },
  { to: "/testimonials", label: "Testimonials" },
  { to: "/gallery", label: "Gallery" },
  { to: "/shop", label: "Shop" },
  { to: "/contact", label: "Contact" },
] as const;

export const testimonials = [
  { name: "Kelvin T.", id: "WeSDMy6zQPI", kind: "On-Demand" },
  { name: "Nicole T.", id: "6lGjv4FPe7Q", kind: "Personal Training" },
  { name: "Thuy C.", id: "JTlIo7Ac04U", kind: "Personal Training" },
  { name: "Shawana C.", id: "LAUp20BVI-g", kind: "Personal Training" },
  { name: "Gwen C.", id: "B3NAVmX5Oj4", kind: "On-Demand" },
  { name: "Adrian", id: "DEu9C-t-JJI", kind: "Personal Training" },
];

export const gallery = [
  ["BNA%201.jpg", "Client before and after transformation"],
  ["BNA%202.jpg", "Client before and after transformation"],
  ["BNA%203.jpg", "Client before and after transformation"],
  ["BNA%204.jpg", "Client before and after transformation"],
  ["Angela%20Massey%20Front.png", "Angela's transformation, front view"],
  ["Angela%20Massey%20Side.png", "Angela's transformation, side view"],
  ["Gwen%20Cagnolotti%20Side.png", "Gwen's transformation, side view"],
  ["a2d0587ad1bd966d815a48531ed3b7f2.jpg", "Client training result"],
  ["a54664dd74898962efb318a90a40a3f9.jpg", "Client training result"],
  ["a91c919a005456fcef4d093a90bee00e.jpg", "Client training result"],
  ["0835e1e6c34712b00c149d03018729c4.jpg", "Client training result"],
  ["1eb32ac8bf5035a48714fef1bbc4c39c.jpg", "Client training result"],
  ["2296715e1d53310968f802a47e1f91a9.jpg", "Client training result"],
  ["05bc52e883487c3ae764f7eab3c9a4ad.jpg", "Client training result"],
  ["e8a119c1d9197d7ebb16466f7fc96430.jpg", "Training session at the studio"],
  ["153a4a7b2f679fc1082a361ebddd4f42.JPG", "Training session at the studio"],
  ["8becd02880b7aa92b19e26727b628d96.jpg", "Training session at the studio"],
  ["6d9a72e788b0014f17de60bb5ba58c0e.jpg", "Training session at the studio"],
  ["53cd4884fafb5e5c054c6dc858468aac.jpg", "Training session at the studio"],
  ["36599f99351c0d0dea1032ade602b87f.jpg", "Training session at the studio"],
].map(([f, alt]) => ({ src: img(f!, 800), alt: alt! }));
