import { Play } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { ClientTestimonial } from "@/lib/site";

export function TestimonialCard({ testimonial: t }: { testimonial: ClientTestimonial }) {
  const videoId = t.id ?? t.relatedVideoId;
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <Dialog>
      <article className="overflow-hidden rounded-lg border border-border bg-card">
        {t.id && (
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              className="relative block aspect-video h-auto w-full overflow-hidden rounded-none p-0"
              aria-label={`Play ${t.name}'s testimonial`}
              onClick={(event) => {
                opener.current = event.currentTarget;
              }}
            >
              <img
                src={`https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`}
                alt=""
                loading="lazy"
                width={480}
                height={360}
                className="size-full object-cover"
              />
              <span className="absolute inset-0 flex items-center justify-center bg-background/20">
                <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Play className="size-6" aria-hidden="true" />
                </span>
              </span>
            </Button>
          </DialogTrigger>
        )}
        <div className="p-6">
          <h3 data-edit-field="name" className="text-2xl font-bold uppercase">{t.name}</h3>
          <p data-edit-field="kind" className="mt-1 text-sm text-copper">{t.kind}</p>
          {t.quote &&
            (t.quote.length > 240 ? (
              <div data-edit-field="quote" className="mt-4 text-muted-foreground">
                <p>{t.quote.slice(0, t.quote.lastIndexOf(" ", 200))}…</p>
                <DialogTrigger asChild>
                  <Button
                    variant="link"
                    className="mt-3 h-auto min-h-11 whitespace-normal px-0 text-left text-copper"
                    onClick={(event) => {
                      opener.current = event.currentTarget;
                    }}
                  >
                    Read {t.name}&apos;s full testimonial
                  </Button>
                </DialogTrigger>
              </div>
            ) : (
              <blockquote data-edit-field="quote" className="mt-4 leading-relaxed text-muted-foreground">
                {t.quote}
              </blockquote>
            ))}
        </div>
      </article>
      {(videoId || t.quote) && (
        <DialogContent
          className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto p-4 pt-12 sm:p-6 sm:pt-12"
          onCloseAutoFocus={(event) => {
            if (opener.current?.isConnected) {
              event.preventDefault();
              opener.current.focus();
            }
          }}
        >
          <DialogTitle className="text-3xl uppercase">{t.name}</DialogTitle>
          <DialogDescription>{t.kind}</DialogDescription>
          {videoId && (
            <iframe
              className="aspect-video w-full"
              src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&cc_load_policy=1`}
              title={`${t.name} testimonial video`}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          )}
          {t.quote && (
            <blockquote className="whitespace-pre-line border-l-2 border-copper pl-5 text-lg leading-relaxed">
              {t.quote}
            </blockquote>
          )}
          {videoId && (
            <a
              href={`https://www.youtube.com/watch?v=${videoId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-copper underline underline-offset-4"
            >
              Watch on YouTube<span className="sr-only"> (opens in new tab)</span>
            </a>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
