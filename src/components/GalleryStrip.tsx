import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Expand } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type GalleryImage = { src: string; alt: string; fit?: "contain" | "cover"; focalX?: number; focalY?: number };
export function GalleryStrip({ title, images }: { title: string; images: GalleryImage[] }) {
  const strip = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const [selected, setSelected] = useState<number | null>(null);
  const image = selected === null ? undefined : images[selected];
  function updateEdges() {
    const el = strip.current;
    if (el)
      setEdges({
        start: el.scrollLeft < 2,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
      });
  }
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    updateEdges();
    return () => observer.disconnect();
  }, []);
  function scroll(direction: number) {
    const el = strip.current;
    if (el)
      el.scrollBy({
        left: direction * el.clientWidth * 0.85,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <section aria-label={title} className="border-b border-border py-12">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold uppercase sm:text-4xl">{title}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{images.length} photos</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={`Previous ${title} photos`}
            disabled={edges.start}
            onClick={() => scroll(-1)}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label={`Next ${title} photos`}
            disabled={edges.end}
            onClick={() => scroll(1)}
          >
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <ul
        ref={strip}
        onScroll={updateEdges}
        tabIndex={0}
        aria-label={`${title} photos`}
        className="gallery-strip flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4"
      >
        {images.map((g, i) => (
          <li
            key={`${g.src}-${i}`}
            className="w-[85%] max-w-lg shrink-0 snap-start sm:w-[60%] lg:w-[42%]"
          >
            <Button
              variant="ghost"
              className="group relative aspect-[4/3] h-auto w-full overflow-hidden rounded-lg border border-border bg-card p-2"
              aria-label={`Enlarge ${g.alt}, photo ${i + 1}`}
              onClick={(event) => {
                opener.current = event.currentTarget;
                setSelected(i);
              }}
            >
              <img
                src={g.src}
                alt={g.alt}
                loading="lazy"
                className={`size-full ${g.fit === "cover" ? "object-cover" : "object-contain"}`}
                style={{ objectPosition: `${g.focalX ?? 50}% ${g.focalY ?? 50}%` }}
              />
              <span className="absolute bottom-3 right-3 flex size-10 items-center justify-center rounded-md bg-background/90 text-foreground">
                <Expand aria-hidden="true" />
              </span>
            </Button>
          </li>
        ))}
      </ul>
      <Dialog
        open={image !== undefined}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <DialogContent
          className="max-h-[95dvh] w-[calc(100%-1rem)] max-w-6xl overflow-y-auto p-4 pt-12"
          onCloseAutoFocus={(event) => {
            if (opener.current?.isConnected) {
              event.preventDefault();
              opener.current.focus();
            }
          }}
        >
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Photo {(selected ?? 0) + 1} of {images.length}
          </DialogDescription>
          {image && (
            <img
              src={image.src}
              alt={image.alt}
              className="max-h-[65dvh] w-full object-contain"
              style={{ objectPosition: `${image.focalX ?? 50}% ${image.focalY ?? 50}%` }}
            />
          )}
          <div className="flex justify-between">
            <Button
              variant="outline"
              aria-label="Previous photo"
              disabled={selected === null || selected === 0}
              onClick={() => setSelected((n) => (n === null ? null : Math.max(0, n - 1)))}
            >
              <ArrowLeft aria-hidden="true" /> Previous
            </Button>
            <Button
              variant="outline"
              aria-label="Next photo"
              disabled={selected === null || selected >= images.length - 1}
              onClick={() =>
                setSelected((n) => (n === null ? null : Math.min(images.length - 1, n + 1)))
              }
            >
              Next <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
