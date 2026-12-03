import { useEffect, useId, useRef, useState } from "react";
import { Bold, Italic, Link2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, fieldClass } from "./form";
import { safeHref, type RichText } from "@/lib/content";

function RichParagraph({
  label,
  block,
  onChange,
  onRemove,
}: {
  label: string;
  block: RichText[number];
  onChange: (value: RichText[number]) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const [link, setLink] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  function mark(key: "bold" | "italic" | "href", markValue: boolean | string) {
    const text = block.children.map((span) => span.text).join("");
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
    onChange({ ...block, children });
    input.current?.focus();
    input.current?.setSelectionRange(from, to);
  }
  return (
    <div className="space-y-3 rounded border border-border p-3">
      <Field label={label} htmlFor={`${id}-text`}>
        <textarea
          ref={input}
          id={`${id}-text`}
          data-rich-paragraph
          className={`${fieldClass} h-auto min-h-28 py-3`}
          value={block.children.map((span) => span.text).join("")}
          onChange={(event) =>
            onChange({
              ...block,
              children: [{ ...(block.children[0] ?? {}), text: event.target.value }],
            })
          }
        />
      </Field>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`${label} formatting`}>
        <label className="min-w-0 flex-1 text-sm">
          Paragraph style
          <select
            className={`${fieldClass} mt-1`}
            value={block.type}
            onChange={(event) =>
              onChange({ ...block, type: event.target.value as RichText[number]["type"] })
            }
          >
            <option value="paragraph">Paragraph</option>
            <option value="subheading">Subheading</option>
            <option value="bullet">Bullet list</option>
            <option value="numbered">Numbered list</option>
          </select>
        </label>
        <Button
          className="self-end"
          size="icon"
          variant="outline"
          aria-label={`Bold selected text in ${label}`}
          title="Bold selected text"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => mark("bold", true)}
        >
          <Bold aria-hidden="true" />
        </Button>
        <Button
          className="self-end"
          size="icon"
          variant="outline"
          aria-label={`Italic selected text in ${label}`}
          title="Italic selected text"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => mark("italic", true)}
        >
          <Italic aria-hidden="true" />
        </Button>
      </div>
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Field label={`Link destination for ${label}`} htmlFor={`${id}-link`}>
            <input
              id={`${id}-link`}
              className={fieldClass}
              value={link}
              onChange={(event) => setLink(event.target.value)}
            />
          </Field>
        </div>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Link selected text in ${label}`}
          title="Link selected text"
          disabled={!safeHref.safeParse(link).success}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => mark("href", link)}
        >
          <Link2 aria-hidden="true" />
        </Button>
      </div>
      <Button variant="ghost" onClick={onRemove}>
        <Trash2 aria-hidden="true" />
        Remove {label}
      </Button>
    </div>
  );
}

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
  const blocks: RichText =
    value ?? plain.split(/\n\s*\n/).map((text) => ({ type: "paragraph", children: [{ text }] }));
  const root = useRef<HTMLFieldSetElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef(0);
  const [focusRequest, setFocusRequest] = useState(0);
  useEffect(() => {
    if (focusRequest)
      (
        root.current?.querySelectorAll<HTMLTextAreaElement>("[data-rich-paragraph]")[
          nextFocus.current
        ] ?? add.current
      )?.focus();
  }, [focusRequest]);
  function focus(index: number) {
    nextFocus.current = Math.max(0, index);
    setFocusRequest((value) => value + 1);
  }
  return (
    <fieldset ref={root} className="min-w-0 space-y-3">
      <legend className="mb-2 font-semibold">{label}</legend>
      {blocks.map((block, index) => (
        <RichParagraph
          key={index}
          label={`${label} paragraph ${index + 1}`}
          block={block}
          onChange={(next) => onChange(blocks.map((value, i) => (i === index ? next : value)))}
          onRemove={() => {
            onChange(blocks.filter((_, i) => i !== index));
            focus(Math.min(index, blocks.length - 2));
          }}
        />
      ))}
      <Button
        ref={add}
        variant="outline"
        onClick={() => {
          onChange([...blocks, { type: "paragraph", children: [{ text: "" }] }]);
          focus(blocks.length);
        }}
      >
        <Plus aria-hidden="true" />
        Add paragraph
      </Button>
    </fieldset>
  );
}
