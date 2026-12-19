import { useSuspenseQuery } from "@tanstack/react-query";
import { site } from "@bpf/shared/site";
import { navigationQueryOptions } from "../lib/content.functions";
import { SiteNavLink } from "./SiteNavLink";

export function SiteFooter() {
  const { data: navigation } = useSuspenseQuery(navigationQueryOptions());
  return (
    <footer className="mt-24 border-t border-border bg-accent">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-3">
        <div>
          <p className="font-display text-3xl font-bold uppercase">Beyond Physical Fitness</p>
        </div>
        <div>
          <h2 className="eyebrow">Explore</h2>
          <ul className="mt-4 grid grid-cols-2 gap-2">
            {navigation.map((item) => (
              <li key={item.slug}>
                <SiteNavLink
                  item={item}
                  className="inline-flex min-h-11 items-center underline-offset-4 hover:underline"
                />
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow">Connect</h2>
          <address className="mt-4 space-y-1 not-italic text-muted-foreground">
            <p>{site.address}</p>
            <p>
              <a
                className="text-foreground underline-offset-4 hover:underline"
                href={site.phoneHref}
              >
                {site.phone}
              </a>
            </p>
            <p>
              <a
                className="break-all text-foreground underline-offset-4 hover:underline"
                href={`mailto:${site.email}`}
              >
                {site.email}
              </a>
            </p>
          </address>
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Social media">
            {site.social.map((s) => (
              <li key={s.label}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-semibold hover:border-copper hover:text-copper"
                >
                  {s.label}
                  <span className="sr-only"> (opens in new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-border py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Beyond Physical Fitness. All rights reserved.
      </div>
    </footer>
  );
}
