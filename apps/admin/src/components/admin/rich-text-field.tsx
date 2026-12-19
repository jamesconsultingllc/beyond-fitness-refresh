import { useId, useRef, useState } from "react";
import { Bold, Italic, Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@bpf/ui/ui/button";
import { Field, fieldClass } from "./form";
import { safeHref, type RichText } from "@bpf/content/content";
export function RichTextField({
  label,
  plain,
  value,
  onChange,
}: {
  label: string;
  plain: string;
  value?: RichText;
  onChange: (value: RichText) => void;
}) {
  const linkId = useId();
  const blocks: RichText =
    value ?? plain.split(/\n\s*\n/).map((text) => ({ type: "paragraph", children: [{ text }] }));
  const [active, setActive] = useState(0);
  const [link, setLink] = useState("");
  const input = useRef<HTMLTextAreaElement | null>(null);
  function mark(key: "bold" | "italic" | "href", markValue: boolean | string) {
    const block = blocks[active];
    if (!block) return;
    const text = block.children.map((s) => s.text).join("");
    const start = input.current?.selectionStart ?? 0;
    const end = input.current?.selectionEnd ?? text.length;
    const from = start === end ? 0 : start;
    const to = start === end ? text.length : end;
    let offset = 0;
    const children = block.children.flatMap((span) => {
      const left = offset;
      const right = offset + span.text.length;
      offset = right;
      const a = Math.max(from, left);
      const b = Math.min(to, right);
      if (a >= b) return [span];
      return [
        ...(a > left ? [{ ...span, text: span.text.slice(0, a - left) }] : []),
        { ...span, text: span.text.slice(a - left, b - left), [key]: markValue },
        ...(b < right ? [{ ...span, text: span.text.slice(b - left) }] : []),
      ];
    });
    onChange(blocks.map((b, i) => (i === active ? { ...b, children } : b)));
  }
  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-1" role="toolbar" aria-label={`${label} formatting`}>
        <select
          aria-label="Paragraph style"
          className={`${fieldClass} w-auto`}
          value={blocks[active]?.type ?? "paragraph"}
          onChange={(e) =>
            onChange(
              blocks.map((b, i) =>
                i === active ? { ...b, type: e.target.value as RichText[number]["type"] } : b,
              ),
            )
          }
        >
          <option value="paragraph">Paragraph</option>
          <option value="subheading">Subheading</option>
          <option value="bullet">Bullet list</option>
          <option value="numbered">Numbered list</option>
        </select>
        <Button
          size="icon"
          variant="outline"
          aria-label="Bold selected text"
          title="Bold selected text"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => mark("bold", true)}
        >
          <Bold />
        </Button>
        <Button
          size="icon"
          variant="outline"
          aria-label="Italic selected text"
          title="Italic selected text"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => mark("italic", true)}
        >
          <Italic />
        </Button>
      </div>
      {blocks.map((block, i) => (
        <div key={i} className="flex items-start gap-1">
          <textarea
            aria-label={`${label} paragraph ${i + 1}`}
            className={`${fieldClass} h-auto min-h-28 py-3`}
            value={block.children.map((s) => s.text).join("")}
            onFocus={(e) => {
              setActive(i);
              input.current = e.currentTarget;
            }}
            onChange={(e) => {
              const first = block.children[0];
              onChange(
                blocks.map((b, j) =>
                  j === i ? { ...b, children: [{ ...(first ?? {}), text: e.target.value }] } : b,
                ),
              );
            }}
          />
          <Button
            size="icon"
            variant="ghost"
            aria-label={`Remove paragraph ${i + 1}`}
            onClick={() => {
              onChange(blocks.filter((_, j) => j !== i));
              setActive(0);
            }}
          >
            <Trash2 />
          </Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Field label="Link destination" htmlFor={linkId}>
          <input
            id={linkId}
            className={fieldClass}
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
        </Field>
        <Button
          variant="outline"
          size="icon"
          aria-label="Link selected text"
          title="Link selected text"
          className="mt-6"
          disabled={!safeHref.safeParse(link).success}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => mark("href", link)}
        >
          <Link2 />
        </Button>
      </div>
      <Button
        variant="outline"
        onClick={() => {
          onChange([...blocks, { type: "paragraph", children: [{ text: "" }] }]);
          setActive(blocks.length);
        }}
      >
        <Plus /> Add paragraph
      </Button>
    </fieldset>
  );
}
