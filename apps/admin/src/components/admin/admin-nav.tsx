import { Link } from "@tanstack/react-router";
import { siteOrigins } from "@bpf/shared/site";
import { ExternalLink } from "lucide-react";

const tabs = [{ to: "/admin/content", label: "Website content" }] as const;
const tabClass = "rounded-md px-3 py-2 font-semibold text-muted-foreground hover:text-foreground";

/** Editor tabs, then Shopify admin and the public website, which open in new tabs so the editor stays open. */
export function AdminNav({ shopifyAdminUrl }: { shopifyAdminUrl: string }) {
  const externalLinks = [
    { label: "Shopify admin", href: shopifyAdminUrl },
    { label: "View website", href: siteOrigins.public },
  ];
  return (
    <nav aria-label="Admin" className="mt-2 flex flex-wrap gap-2">
      {tabs.map((t) => (
        <Link
          key={t.to}
          to={t.to}
          className={tabClass}
          activeProps={{ className: "bg-accent text-foreground" }}
        >
          {t.label}
        </Link>
      ))}
      {externalLinks.map((link) => (
        <a
          key={link.label}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          className={`${tabClass} inline-flex items-center gap-1.5`}
        >
          {link.label} <ExternalLink className="size-4" aria-hidden="true" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      ))}
    </nav>
  );
}
