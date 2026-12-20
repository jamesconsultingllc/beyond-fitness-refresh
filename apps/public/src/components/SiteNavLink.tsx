import { Link } from "@tanstack/react-router";
import { nav } from "@bpf/shared/site";

export function SiteNavLink({
  item,
  className,
  onClick,
}: {
  item: { title: string; slug: string };
  className: string;
  onClick?: () => void;
}) {
  const known = nav.find((entry) => entry.to === item.slug);
  const activeProps = {
    className: "text-copper underline decoration-2 underline-offset-8",
    "aria-current": "page",
  } as const;
  const handlers = onClick ? { onClick } : {};
  if (known) {
    return (
      <Link
        to={known.to}
        className={className}
        activeProps={activeProps}
        activeOptions={{ exact: true }}
        {...handlers}
      >
        {item.slug === "/shop" ? "Shop" : item.slug === "/pricing" ? known.label : item.title}
      </Link>
    );
  }
  if (item.slug.startsWith("/pages/")) {
    return (
      <Link
        to="/pages/$slug"
        params={{ slug: item.slug.slice(7) }}
        className={className}
        activeProps={activeProps}
        activeOptions={{ exact: true }}
        {...handlers}
      >
        {item.title}
      </Link>
    );
  }
  return null;
}
