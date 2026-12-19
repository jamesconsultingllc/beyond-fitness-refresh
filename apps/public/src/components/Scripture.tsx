import { scriptures } from "@bpf/shared/site";

export function Scripture({ page }: { page: keyof typeof scriptures }) {
  const scripture = scriptures[page];
  return (
    <aside aria-label="Scripture" className="mx-auto max-w-4xl px-4 pt-16 text-center sm:px-6">
      <blockquote className="text-xl leading-relaxed text-muted-foreground">
        <p>{scripture.text}</p>
        <footer className="mt-4 font-semibold text-copper">{scripture.reference}</footer>
      </blockquote>
    </aside>
  );
}
