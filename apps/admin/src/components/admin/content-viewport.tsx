import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ContentRenderer } from "@bpf/ui/content/ContentRenderer";
import type { PageContent } from "@bpf/content/content";
import type { EditorSelection } from "@bpf/content/content-editing";
import { googleFontsUrl } from "@bpf/content/content";
import { siteOrigins } from "@bpf/shared/site";
export type PreviewSize = "phone" | "tablet" | "desktop";
const widths = { phone: 390, tablet: 768, desktop: 1280 };
/** about:blank inherits origin, never stores drafts in a visitor-accessible URL. */
export function ContentViewport({
  content,
  size,
  selection,
  onSelect,
  interactive = false,
}: {
  content: PageContent;
  size: PreviewSize;
  selection?: EditorSelection;
  onSelect?: (s: EditorSelection) => void;
  interactive?: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const outer = useRef<HTMLDivElement>(null);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [available, setAvailable] = useState(widths[size]);
  useEffect(() => {
    const element = outer.current;
    if (!element) return;
    // Ignore sub-pixel jitter so scaled height changes cannot feed back into width and oscillate.
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        const next = Math.floor(entry.contentRect.width);
        setAvailable((previous) => (Math.abs(previous - next) > 1 ? next : previous));
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  function prepare() {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    doc.documentElement.lang = "en";
    doc.head.replaceChildren();
    const base = doc.createElement("base");
    base.href = `${siteOrigins.public}/`;
    base.target = "_blank";
    doc.head.append(base);
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((source) => {
      const copy = source.cloneNode(true);
      if (source instanceof HTMLLinkElement && copy instanceof HTMLLinkElement)
        copy.href = source.href;
      doc.head.append(copy);
    });
    setMount(doc.body);
  }
  useEffect(() => {
    prepare();
  }, []);
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!doc || !mount) return;
    const href = googleFontsUrl(content.theme);
    const old = doc.querySelector("[data-preview-fonts]");
    old?.remove();
    if (href) {
      const link = doc.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.dataset["previewFonts"] = "true";
      doc.head.append(link);
    }
  }, [content.theme, mount]);
  const width = widths[size];
  const scale = Math.min(1, available / width);
  return (
    <div
      ref={outer}
      className="min-w-0 overflow-hidden border border-border bg-background"
      data-preview-size={size}
    >
      <div className="relative mx-auto" style={{ height: 760 * scale, width: width * scale }}>
        <iframe
          ref={frame}
          title={`${content.title} ${size} ${interactive ? "visitor" : "editing"} preview`}
          src="about:blank"
          onLoad={prepare}
          className="absolute left-0 top-0 origin-top-left border-0"
          style={{ width, height: 760, transform: `scale(${scale})` }}
        />
        {mount &&
          createPortal(
            <ContentRenderer
              content={content}
              mode="draft"
              {...(!interactive && onSelect
                ? { onSelectTarget: onSelect, ...(selection ? { selection } : {}) }
                : {})}
            />,
            mount,
          )}
      </div>
    </div>
  );
}
