import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { fetchInventory } from "@/lib/admin-api";

// Admin area. Cloudflare Access guards /admin* before the Worker runs; the API behind it
// re-verifies the Access token on every request. Nothing sensitive is server-rendered here.
export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Shop admin | Beyond Physical Fitness" },
      { name: "description", content: "Manage the Beyond Physical Fitness shop." },
      { property: "og:title", content: "Shop admin | Beyond Physical Fitness" },
      { property: "og:description", content: "Manage the Beyond Physical Fitness shop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

const tabs = [
  { to: "/admin/orders", label: "Orders" },
  { to: "/admin/inventory", label: "Inventory" },
  { to: "/admin/content", label: "Website content" },
] as const;

function AdminLayout() {
  // Same query the Inventory page uses; here only for the signed-in email.
  const { data } = useQuery({ queryKey: ["admin", "inventory"], queryFn: fetchInventory });
  return (
    <section className="mx-auto max-w-[1600px] px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-copper">Site admin</p>
          <nav aria-label="Admin" className="mt-2 flex gap-2">
            {tabs.map((t) => (
              <Link
                key={t.to}
                to={t.to}
                className="rounded-md px-3 py-2 font-semibold text-muted-foreground hover:text-foreground"
                activeProps={{ className: "bg-accent text-foreground" }}
              >
                {t.label}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {data?.user && <span>{data.user}</span>}
          {/* Cloudflare Access sign-out endpoint (served at the edge, not by the app);
              returnTo sends the user to the shop's home page instead of Access's "logged out" page. */}
          <a
            href="/cdn-cgi/access/logout"
            onClick={(e) => {
              e.preventDefault();
              const home = `${window.location.origin}/`;
              window.location.assign(`/cdn-cgi/access/logout?returnTo=${encodeURIComponent(home)}`);
            }}
            className="btn-outline !px-3 !py-2 text-sm"
          >
            <LogOut className="size-4" aria-hidden="true" /> Sign out
          </a>
        </div>
      </div>
      <div className="pt-6" id="admin-content">
        <Outlet />
      </div>
    </section>
  );
}
