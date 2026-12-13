import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Menu, UserRound, X } from "lucide-react";
import { site } from "@/lib/site";
import { useSuspenseQuery } from "@tanstack/react-query";
import { navigationQueryOptions } from "@/lib/content.functions";
import { SiteNavLink } from "@/components/SiteNavLink";
import { CartButton } from "@/components/CartDrawer";

/** `accountUrl` is Shopify's sign-in/orders page; null hides the link when the store isn't configured. */
export function SiteHeader({ accountUrl }: { accountUrl?: string | null }) {
  const [open, setOpen] = useState(false);
  const { data: navigation } = useSuspenseQuery(navigationQueryOptions());
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <Link to="/" className="flex items-center gap-3" aria-label={`${site.name} home`}>
          <img
            src={site.logo.replace("rs=w:1400", "rs=w:120")}
            alt=""
            width={44}
            height={44}
            className="size-11 rounded-full object-cover"
          />
          <span className="hidden font-display text-2xl font-bold uppercase tracking-wide min-[440px]:block">
            Beyond <span className="text-copper">Physical</span> Fitness
          </span>
        </Link>
        <nav aria-label="Main" className="hidden xl:block">
          <ul className="flex items-center gap-1">
            {navigation.map((item) => (
              <li key={item.slug}>
                <SiteNavLink
                  item={item}
                  className="rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
                />
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          {accountUrl && (
            <a
              href={accountUrl}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-md border border-border px-3 text-sm font-semibold transition-colors hover:border-copper"
            >
              <UserRound className="size-5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">My Account</span>
            </a>
          )}
          <CartButton />
          <button
            type="button"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border xl:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-border xl:hidden">
          <ul className="mx-auto max-w-7xl px-4 py-2">
            {navigation.map((item) => (
              <li key={item.slug}>
                <SiteNavLink
                  item={item}
                  onClick={() => setOpen(false)}
                  className="block py-3 text-lg font-semibold"
                />
              </li>
            ))}
            {accountUrl && (
              <li>
                <a href={accountUrl} className="block py-3 text-lg font-semibold">
                  My Account
                </a>
              </li>
            )}
          </ul>
        </nav>
      )}
    </header>
  );
}
