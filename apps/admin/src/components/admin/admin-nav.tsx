import { Link } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";

const tabs = [{ to: "/admin/content", label: "Website content" }] as const;
const tabClass = "rounded-md px-3 py-2 font-semibold text-muted-foreground hover:text-foreground";

/** Editor tabs, then Shopify admin, which opens in a new tab so the editor stays open. */
export function AdminNav({ shopifyAdminUrl }: { shopifyAdminUrl: string }) {
  return (
    <nav aria-label="Admin" className="mt-2 flex gap-2">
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
      <a
        href={shopifyAdminUrl}
        target="_blank"
        rel="noreferrer"
        className={`${tabClass} inline-flex items-center gap-1.5`}
      >
        Shopify admin <ExternalLink className="size-4" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </nav>
  );
}
