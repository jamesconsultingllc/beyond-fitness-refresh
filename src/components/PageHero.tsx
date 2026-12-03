export function PageHero({ eyebrow, title, intro }: { eyebrow: string; title: string; intro?: string }) {
  return (
    <section className="border-b border-border bg-accent">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24">
        <p data-edit-field="eyebrow" className="eyebrow">{eyebrow}</p>
        <h1 data-edit-field="title" className="mt-3 text-5xl font-bold uppercase md:text-7xl">{title}</h1>
        {intro && <p data-edit-field="intro" className="mt-5 max-w-2xl text-lg text-muted-foreground">{intro}</p>}
      </div>
    </section>
  );
}
