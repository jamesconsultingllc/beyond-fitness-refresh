import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as TestimonialsRoute } from "@/routes/testimonials";
import { Route as GalleryRoute } from "@/routes/gallery";
import { Route as AboutRoute } from "@/routes/about";
import { GalleryStrip } from "@/components/GalleryStrip";
import { SocialPost } from "@/components/SocialPost";
import { TestimonialCard } from "@/components/TestimonialCard";
import { galleryGroups, site, testimonials, writtenTestimonials } from "@/lib/site";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Migrated site content", () => {
  it.each(testimonials)("opens $name's video in an overlay and removes it on close", (story) => {
    const { container } = render(<TestimonialCard testimonial={story} />);
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `Play ${story.name}'s testimonial` }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByTitle(`${story.name} testimonial video`)).toHaveAttribute(
      "src",
      `https://www.youtube-nocookie.com/embed/${story.id}?autoplay=1&cc_load_policy=1`,
    );
    expect(container.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
  });

  it.each(["Play Yolanda M.'s testimonial", "Read Yolanda M.'s full testimonial"])(
    "restores focus to the actual paired-story opener: %s",
    async (label) => {
      render(<TestimonialCard testimonial={testimonials.find((t) => t.name === "Yolanda M.")!} />);
      const trigger = screen.getByRole("button", { name: label });
      trigger.focus();
      fireEvent.click(trigger);
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
      await waitFor(() => expect(trigger).toHaveFocus());
    },
  );

  it("does not intercept arrow keys from a testimonial dialog", () => {
    const Page = TestimonialsRoute.options.component!;
    const { container } = render(<Page />);
    const trigger = container.querySelector('button[aria-label="Play Kelvin T.\'s testimonial"]')!;
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(fireEvent.keyDown(dialog, { key: "ArrowRight", cancelable: true })).toBe(true);
  });

  it("plays the About video in an overlay instead of inline", () => {
    const Page = AboutRoute.options.component!;
    const { container } = render(<Page />);
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: "Play Why Train With Us - Beyond Physical Fitness" }),
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByTitle("Why Train With Us - Beyond Physical Fitness"),
    ).toHaveAttribute(
      "src",
      `https://www.youtube-nocookie.com/embed/${site.whyTrainVideo}?autoplay=1&cc_load_policy=1`,
    );
    expect(container.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
  });

  it("renders all client videos and written stories, pairing Yolanda's words with her video", () => {
    const Page = TestimonialsRoute.options.component!;
    render(<Page />);
    fireEvent.click(
      within(screen.getByRole("region", { name: "Client videos" })).getByRole("button", {
        name: "Show all",
      }),
    );
    fireEvent.click(
      within(screen.getByRole("region", { name: "Written testimonials" })).getByRole("button", {
        name: "Show all",
      }),
    );

    expect(screen.getAllByRole("button", { name: /^Play .* testimonial$/ })).toHaveLength(14);
    for (const { name } of writtenTestimonials) {
      expect(screen.getAllByRole("heading", { name }).length).toBeGreaterThan(0);
    }

    const play = screen.getByRole("button", { name: "Play Yolanda M.'s testimonial" });
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.click(play);
    const dialog = screen.getByRole("dialog");
    const quote = writtenTestimonials.find((t) => t.name === "Yolanda M.")!.quote;
    expect(within(dialog).getByText(quote)).toBeVisible();
    expect(within(dialog).getByTitle("Yolanda M. testimonial video")).toHaveAttribute(
      "src",
      "https://www.youtube-nocookie.com/embed/JrSwB499tug?autoplay=1&cc_load_policy=1",
    );
    expect(within(dialog).queryByText(/Lena L\./)).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.querySelector("iframe")).not.toBeInTheDocument();
  });

  it("opens long written-only stories in an overlay without expanding the card", async () => {
    const Page = TestimonialsRoute.options.component!;
    render(<Page />);
    fireEvent.click(
      within(screen.getByRole("region", { name: "Written testimonials" })).getByRole("button", {
        name: "Show all",
      }),
    );
    const trigger = screen.getByRole("button", { name: "Read Byron B.'s full testimonial" });
    const card = trigger.closest("article")!;
    const quote = writtenTestimonials.find((t) => t.name === "Byron B.")!.quote;
    expect(screen.queryByText(quote)).not.toBeInTheDocument();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(quote)).toHaveTextContent(
      "The key is to be patient and the change will come",
    );
    expect(within(card).queryByText(quote)).not.toBeInTheDocument();
    expect(dialog.querySelector("iframe")).not.toBeInTheDocument();
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it.each(["Client videos", "Written testimonials"])(
    "opens paired stories in %s in a video-and-quote overlay instead of expanding the card",
    (section) => {
      const Page = TestimonialsRoute.options.component!;
      render(<Page />);
      const written = screen.getByRole("region", { name: section });
      fireEvent.click(within(written).getByRole("button", { name: "Show all" }));
      fireEvent.click(
        within(written).getByRole("button", { name: "Read Yolanda M.'s full testimonial" }),
      );
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByTitle("Yolanda M. testimonial video")).toBeInTheDocument();
      expect(
        within(dialog).getByText(
          writtenTestimonials.find((story) => story.name === "Yolanda M.")!.quote,
        ),
      ).toBeInTheDocument();
      expect(
        within(written).queryByText(
          writtenTestimonials.find((story) => story.name === "Yolanda M.")!.quote,
        ),
      ).not.toBeInTheDocument();
    },
  );

  it("toggles videos and written stories independently without removing any stories", () => {
    const Page = TestimonialsRoute.options.component!;
    render(<Page />);
    const videos = screen.getByRole("region", { name: "Client videos" });
    const written = screen.getByRole("region", { name: "Written testimonials" });
    expect(screen.getByRole("region", { name: "Client videos carousel" })).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Written testimonials carousel" }),
    ).toBeInTheDocument();
    expect(within(videos).getByRole("button", { name: "Show all" })).toBeInTheDocument();
    expect(within(videos).queryByRole("button", { name: "Carousel view" })).not.toBeInTheDocument();
    fireEvent.click(within(written).getByRole("button", { name: "Show all" }));
    expect(
      screen.queryByRole("region", { name: "Written testimonials carousel" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Client videos carousel" })).toBeInTheDocument();
    expect(within(written).getAllByRole("heading", { level: 3 })).toHaveLength(20);
    fireEvent.click(within(videos).getByRole("button", { name: "Show all" }));
    expect(within(videos).getAllByRole("button", { name: /^Play .* testimonial$/ })).toHaveLength(
      14,
    );
    fireEvent.click(within(written).getByRole("button", { name: "Carousel view" }));
    expect(
      screen.getByRole("region", { name: "Written testimonials carousel" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: "Client videos carousel" }),
    ).not.toBeInTheDocument();
  });

  it("renders every original gallery photo in its own collection", () => {
    const Page = GalleryRoute.options.component!;
    render(<Page />);
    for (const [title, count] of [
      ["The Results", 15],
      ["The Community", 38],
      ["The Trainers", 16],
    ] as const) {
      const collection = screen.getByRole("region", { name: title });
      expect(within(collection).getAllByRole("img")).toHaveLength(count);
      expect(within(collection).getByRole("list")).toHaveAttribute("tabindex", "0");
    }
    expect(screen.getByText("I Corinthians 9:24")).toBeInTheDocument();
  });

  it("enlarges photos and restores focus after navigating the collection", async () => {
    render(
      <GalleryStrip
        title="The Results"
        images={[
          { src: "/first.jpg", alt: "First transformation" },
          { src: "/second.jpg", alt: "Second transformation" },
        ]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "Enlarge First transformation, photo 1" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Previous photo" })).toBeDisabled();
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/first.jpg");
    fireEvent.click(within(dialog).getByRole("button", { name: "Next photo" }));
    expect(within(dialog).getByRole("img")).toHaveAttribute("src", "/second.jpg");
    expect(within(dialog).getByText("Photo 2 of 2")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Next photo" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it("uses the reviewed photo description for both gallery previews and enlarged photos", () => {
    const collection = galleryGroups[1]!;
    render(<GalleryStrip {...collection} />);
    const photo = collection.images[0]!;
    expect(screen.getByRole("img", { name: photo.alt })).toHaveAttribute("src", photo.src);
    fireEvent.click(screen.getByRole("button", { name: `Enlarge ${photo.alt}, photo 1` }));
    expect(
      within(screen.getByRole("dialog")).getByRole("img", { name: photo.alt }),
    ).toHaveAttribute("src", photo.src);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next photo" }));
    const next = collection.images[1]!;
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: next.alt })).toHaveAttribute(
      "src",
      next.src,
    );
  });

  it("preserves the shout-out and original source when Twitter cannot load", () => {
    render(<SocialPost {...site.shoutOut} />);
    expect(screen.getByText(site.shoutOut.text)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /The Baby Spot/ })).toHaveAttribute(
      "href",
      "https://twitter.com/thebabyspotca/status/1494805815462703104",
    );
  });
});
