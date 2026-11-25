import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export type ClientTestimonial = { name: string; id?: string; kind: string; quote?: string; thumbnail?: string };

export function TestimonialCard({ testimonial: t }: { testimonial: ClientTestimonial }) {
  return (
    <article className="overflow-hidden rounded-lg border border-border bg-card">
      {t.id ? (
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="ghost" className="relative block aspect-video h-auto w-full overflow-hidden rounded-none p-0" aria-label={`Play ${t.name}'s testimonial`}>
              {t.thumbnail && <img src={t.thumbnail} alt="" loading="lazy" className="size-full object-cover" />}
              <span className="absolute inset-0 flex items-center justify-center bg-background/20">
                <span className="flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground"><Play className="size-6" aria-hidden="true" /></span>
              </span>
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto p-4 pt-12 sm:p-6 sm:pt-12">
            <DialogTitle className="text-3xl uppercase">{t.name}</DialogTitle>
            <DialogDescription>{t.kind}</DialogDescription>
            <iframe className="aspect-video w-full" src={`https://www.youtube-nocookie.com/embed/${t.id}?autoplay=1`} title={`${t.name} testimonial video`} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
            {t.quote && <blockquote className="border-l-2 border-copper pl-5 text-lg leading-relaxed">{t.quote}</blockquote>}
          </DialogContent>
        </Dialog>
      ) : null}
      <div className="p-6">
        <h2 className="text-2xl font-bold uppercase">{t.name}</h2>
        <p className="mt-1 text-sm text-copper">{t.kind}</p>
        {t.quote && <blockquote className="mt-4 text-muted-foreground">{t.quote}</blockquote>}
      </div>
    </article>
  );
}