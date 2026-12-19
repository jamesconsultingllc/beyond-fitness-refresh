import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import { createServerFn } from "@tanstack/react-start";
import { siteOrigins } from "@bpf/shared/site";
import { AdminNav } from "../components/admin/admin-nav";

const getAdminUrl = createServerFn({ method: "GET" }).handler(async () => {
  const { getShopifyStoreConfig } = await import("@bpf/shared/shopify.server");
  return getShopifyStoreConfig().adminUrl;
});

// Cloudflare Access guards the entire admin host before the Worker runs; the API behind it
// re-verifies the Access token on every request. Nothing sensitive is server-rendered here.
export const Route = createFileRoute("/admin")({
  loader: () => getAdminUrl(),
  head: () => ({
    meta: [
      { title: "Website admin | Beyond Physical Fitness" },
      { name: "description", content: "Manage the Beyond Physical Fitness website." },
      { property: "og:title", content: "Website admin | Beyond Physical Fitness" },
      { property: "og:description", content: "Manage the Beyond Physical Fitness website." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminLayout,
});

function AdminLayout() {
  const adminUrl = Route.useLoaderData();
  const commerce = useRouterState({
    select: (state) => /^\/admin\/(orders|inventory)(\/|$)/.test(state.location.pathname),
  });
  return (
    <section className="mx-auto max-w-[1600px] px-4 py-10 sm:px-6">
      {/* Only this layout repeats navigation, so the skip link and its target live here. */}
      <a href="#admin-content" className="sr-only focus:not-sr-only">
        Skip to admin content
      </a>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-copper">Site admin</p>
          <AdminNav shopifyAdminUrl={adminUrl} />
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          {/* Cloudflare Access sign-out endpoint (served at the edge, not by the app);
              returnTo sends the user to the shop's home page instead of Access's "logged out" page. */}
          <a
            href={`/cdn-cgi/access/logout?returnTo=${encodeURIComponent(`${siteOrigins.public}/`)}`}
            className="btn-outline !px-3 !py-2 text-sm"
          >
            <LogOut className="size-4" aria-hidden="true" /> Sign out
          </a>
        </div>
      </div>
      <div className="pt-6 focus:outline-none" id="admin-content" tabIndex={-1}>
        {commerce ? (
          <div className="rounded-xl border border-border bg-card p-8">
            <h1 className="text-3xl font-bold uppercase">Manage your shop in Shopify</h1>
            <p className="mt-3 text-muted-foreground">
              Products, inventory, customer accounts and orders now live in Shopify. Your
              website-content editor stays here.
            </p>
            <a href={adminUrl} className="btn-copper mt-6">
              Open Shopify admin
            </a>
          </div>
        ) : (
          <Outlet />
        )}
      </div>
    </section>
  );
}
