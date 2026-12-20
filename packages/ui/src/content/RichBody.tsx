import type { RichText } from "@bpf/content/content";
export function RichBody({ value, plain }: { value?: RichText; plain: string }) {
  if (!value)
    return plain.split(/\n\s*\n/).map((text, i) => (
      <p key={i} className="mt-4 whitespace-pre-line leading-relaxed text-muted-foreground">
        {text}
      </p>
    ));
  const inline = (children: RichText[number]["children"]) =>
    children.map((span, i) => {
      let node = <span>{span.text}</span>;
      if (span.bold) node = <strong>{node}</strong>;
      if (span.italic) node = <em>{node}</em>;
      if (span.href)
        node = (
          <a
            href={span.href}
            className="text-copper underline underline-offset-4"
            {...(span.href.startsWith("https:")
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            {node}
          </a>
        );
      return <span key={i}>{node}</span>;
    });
  return (
    <div className="space-y-4 leading-relaxed text-muted-foreground">
      {value.map((block, i) =>
        block.type === "subheading" ? (
          <h3 key={i} className="mt-6 text-2xl font-bold text-foreground">
            {inline(block.children)}
          </h3>
        ) : block.type === "bullet" ? (
          <ul key={i} className="list-disc pl-6">
            <li>{inline(block.children)}</li>
          </ul>
        ) : block.type === "numbered" ? (
          <ol
            key={i}
            start={value.slice(0, i).filter((b) => b.type === "numbered").length + 1}
            className="list-decimal pl-6"
          >
            <li>{inline(block.children)}</li>
          </ol>
        ) : (
          <p key={i} className="mt-4 whitespace-pre-line">
            {inline(block.children)}
          </p>
        ),
      )}
    </div>
  );
}
