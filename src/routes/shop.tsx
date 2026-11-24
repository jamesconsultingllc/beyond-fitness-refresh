import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { PageHero } from "@/components/PageHero";
import { ECWID_STORE_ID, site } from "@/lib/site";

export const Route = createFileRoute("/shop")({
  head: () => ({ meta: [ { title: "Shop | Beyond Physical Fitness" }, { name: "description", content: "Shop Beyond Physical Fitness gear and nutrition products." }, { property: "og:title", content: "Shop | Beyond Physical Fitness" }, { property: "og:description", content: "Shop Beyond Physical Fitness gear and nutrition products." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: Shop,
});

declare global {
  interface Window { xProductBrowser?: (...args: string[]) => void }
}

function Shop() {
  useEffect(() => {
    if (!ECWID_STORE_ID) return;
    const id = `my-store-${ECWID_STORE_ID}`;
    const start = () => window.xProductBrowser?.("categoriesPerRow=3", "views=grid(20,3) list(60) table(60)", "categoryView=grid", "searchView=list", `id=${id}`);
    if (window.xProductBrowser) return start();
    const s = document.createElement("script");
    s.src = `https://app.ecwid.com/script.js?${ECWID_STORE_ID}&data_platform=code`;
    s.async = true;
    s.charset = "utf-8";
    s.onload = start;
    document.body.appendChild(s);
  }, []);

  return (
    <>
      <PageHero eyebrow="Shop" title="The BPF store" intro="Gear and essentials to fuel your training." />
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        {ECWID_STORE_ID ? (
          <div id={`my-store-${ECWID_STORE_ID}`} className="rounded-xl bg-foreground p-4 text-background" />
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
            <h2 className="text-3xl font-bold uppercase">Our store is coming soon</h2>
            <p className="mt-3 text-muted-foreground">In the meantime, shop our nutrition line.</p>
            <a href={site.nutrition} target="_blank" rel="noopener noreferrer" className="btn-copper mt-6">
              Shop nutrition<span className="sr-only"> on Herbalife (opens in new tab)</span>
            </a>
          </div>
        )}
      </section>
    </>
  );
}
