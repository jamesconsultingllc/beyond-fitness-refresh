import type { ReactNode } from "react";

export function PageHero({
  eyebrow,
  title,
  intro,
  aside,
}: {
  eyebrow: string;
  title: string;
  intro?: string;
  aside?: ReactNode;
}) {
  return (
    <section className="border-b border-border bg-accent">
      <div
        className={`mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24${aside ? " grid items-center gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}
      >
        <div className="min-w-0">
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-3 text-5xl font-bold uppercase md:text-7xl">{title}</h1>
          {intro && <p className="mt-5 max-w-2xl text-lg text-muted-foreground">{intro}</p>}
        </div>
        {aside}
      </div>
    </section>
  );
}
