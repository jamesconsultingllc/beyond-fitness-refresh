import { useEffect, useId, useMemo, useRef, useState } from "react";
import AutoScroll from "embla-carousel-auto-scroll";
import { ArrowLeft, ArrowRight, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  type CarouselApi,
} from "@/components/ui/carousel";
import { TestimonialCard } from "@/components/TestimonialCard";
import type { ClientTestimonial } from "@/lib/site";

export function TestimonialsCarousel({
  title,
  stories,
}: {
  title: string;
  stories: ClientTestimonial[];
}) {
  const [api, setApi] = useState<CarouselApi>();
  const [playing, setPlaying] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  const [current, setCurrent] = useState(1);
  const [visible, setVisible] = useState<number[]>([]);
  const contentId = useId();
  const wantsMotion = useRef(true);
  const plugins = useMemo(
    () => [
      AutoScroll({
        speed: 0.35,
        startDelay: 1000,
        playOnInit: false,
        stopOnInteraction: true,
        stopOnFocusIn: true,
      }),
    ],
    [],
  );

  useEffect(() => {
    if (!api) return;
    const motion = api.plugins().autoScroll;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(preference.matches);
    const onPlay = () => setPlaying(true);
    const onStop = () => setPlaying(false);
    const startIfAllowed = () => {
      if (wantsMotion.current && !preference.matches && document.visibilityState === "visible")
        motion.play();
    };
    const updateMotion = () => {
      setReducedMotion(preference.matches);
      if (preference.matches) motion.stop();
      else startIfAllowed();
    };
    const updateVisibility = () => {
      if (document.visibilityState === "hidden") motion.stop();
      else startIfAllowed();
    };
    api.on("autoScroll:play", onPlay).on("autoScroll:stop", onStop).on("reInit", startIfAllowed);
    updateVisibility();
    preference.addEventListener("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      preference.removeEventListener("change", updateMotion);
      document.removeEventListener("visibilitychange", updateVisibility);
      api
        .off("autoScroll:play", onPlay)
        .off("autoScroll:stop", onStop)
        .off("reInit", startIfAllowed);
      motion.stop();
    };
  }, [api]);

  useEffect(() => {
    if (!api) return;
    const update = () => {
      setCurrent(api.selectedScrollSnap() + 1);
      setVisible(api.slidesInView());
    };
    update();
    api.on("select", update).on("slidesInView", update).on("reInit", update);
    return () => {
      api.off("select", update).off("slidesInView", update).off("reInit", update);
    };
  }, [api]);

  function stopMotion() {
    wantsMotion.current = false;
    api?.plugins().autoScroll.stop();
  }

  return (
    <Carousel
      opts={{ align: "start", loop: true, duration: 45, inViewThreshold: 0.6 }}
      plugins={plugins}
      setApi={setApi}
      aria-label={`${title} carousel`}
      onKeyDownCapture={(event) => {
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        stopMotion();
        if (event.key === "ArrowLeft") api?.scrollPrev(reducedMotion);
        else api?.scrollNext(reducedMotion);
      }}
    >
      <div className="mb-8 flex flex-wrap items-center justify-between gap-5">
        <div>
          <p className="text-sm text-muted-foreground">
            Slowly moving stories. Swipe or use the arrows to stop and explore at your pace.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            aria-controls={contentId}
            onClick={() => {
              if (playing) stopMotion();
              else {
                wantsMotion.current = true;
                api?.plugins().autoScroll.play(0);
              }
            }}
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
            {playing ? "Pause slideshow" : "Start slideshow"}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label="Previous testimonial"
            aria-controls={contentId}
            onClick={() => {
              stopMotion();
              api?.scrollPrev(reducedMotion);
            }}
          >
            <ArrowLeft aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            aria-label="Next testimonial"
            aria-controls={contentId}
            onClick={() => {
              stopMotion();
              api?.scrollNext(reducedMotion);
            }}
          >
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
      </div>
      <CarouselContent
        id={contentId}
        className="items-start py-2"
        aria-live="off"
        onFocusCapture={stopMotion}
        onPointerDownCapture={stopMotion}
        onKeyDownCapture={stopMotion}
      >
        {stories.map((story, index) => (
          <CarouselItem
            key={story.name}
            className="md:basis-1/2 lg:basis-1/3"
            aria-label={`${index + 1} of ${stories.length}: ${story.name}`}
            aria-hidden={api && !visible.includes(index) ? true : undefined}
            inert={api && !visible.includes(index) ? true : undefined}
          >
            <TestimonialCard testimonial={story} />
          </CarouselItem>
        ))}
      </CarouselContent>
      <p
        className="mt-5 text-center text-sm text-muted-foreground"
        aria-live={playing ? "off" : "polite"}
        aria-atomic="true"
      >
        Starting at story {current} of {stories.length}
      </p>
    </Carousel>
  );
}
