import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as TestimonialsRoute } from "../../apps/public/src/routes/testimonials";
import { Route as GalleryRoute } from "../../apps/public/src/routes/gallery";
import { Route as AboutRoute } from "../../apps/public/src/routes/about";
import { GalleryStrip } from "@bpf/ui/GalleryStrip";
import { SocialPost } from "@bpf/ui/SocialPost";
import { TestimonialCard } from "@bpf/ui/TestimonialCard";
import { galleryGroups, site, testimonials, writtenTestimonials } from "@bpf/shared/site";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ComponentType } from "react";
import { seedPages } from "@bpf/content/content-seeds";

function renderPage(Page: ComponentType, id: keyof typeof seedPages) {
  const client = new QueryClient();
  const content = seedPages[id]!;
  client.setQueryData(["published-page", content.slug], { content, version: 1 });
  return render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  );
}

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

// Radix tabs switch on mouse down (and on keyboard focus), not on click.
const showTab = (name: RegExp) => {
  fireEvent.mouseDown(screen.getByRole("tab", { name }));
  return screen.getByRole("tabpanel");
};
const VIDEOS = /^Videos/;
const WRITTEN = /^Written/;
const playButtons = (panel: HTMLElement) =>
  within(panel).queryAllByRole("button", { name: /^Play .* testimonial$/ });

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
    const { container } = renderPage(Page, "testimonials");
    const trigger = container.querySelector('button[aria-label="Play Kelvin T.\'s testimonial"]')!;
    fireEvent.click(trigger);
    const dialog = screen.getByRole("dialog");
    expect(fireEvent.keyDown(dialog, { key: "ArrowRight", cancelable: true })).toBe(true);
  });

  it("plays the About video in an overlay instead of inline", () => {
    const Page = AboutRoute.options.component!;
    const { container } = renderPage(Page, "about");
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
    renderPage(Page, "testimonials");
    const videoCount = playButtons(showTab(VIDEOS)).length;
    const written = showTab(WRITTEN);
    expect(videoCount + playButtons(written).length).toBe(14);
    for (const { name } of writtenTestimonials) {
      expect(within(written).getAllByRole("heading", { name }).length).toBeGreaterThan(0);
    }

    showTab(VIDEOS);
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
    renderPage(Page, "testimonials");
    showTab(WRITTEN);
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

  it.each([VIDEOS, WRITTEN])(
    "opens paired stories in the %s tab in a video-and-quote overlay instead of expanding the card",
    (tab) => {
      const Page = TestimonialsRoute.options.component!;
      renderPage(Page, "testimonials");
      const written = showTab(tab);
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

  it("shows videos first in a grid and switches to written stories with the tabs", () => {
    const Page = TestimonialsRoute.options.component!;
    renderPage(Page, "testimonials");
    expect(screen.getByRole("tablist", { name: "Testimonials" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: VIDEOS })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: VIDEOS })).toHaveTextContent("(14)");
    expect(screen.getByRole("tab", { name: WRITTEN })).toHaveTextContent("(20)");
    expect(screen.queryByRole("region", { name: /carousel/ })).not.toBeInTheDocument();

    const videos = screen.getByRole("tabpanel");
    expect(
      within(videos).getByRole("heading", { level: 2, name: "Client videos" }),
    ).toBeInTheDocument();
    expect(playButtons(videos)).toHaveLength(14);

    const written = showTab(WRITTEN);
    expect(screen.getByRole("tab", { name: WRITTEN })).toHaveAttribute("aria-selected", "true");
    expect(within(written).getAllByRole("heading", { level: 3 })).toHaveLength(20);
    // Only the selected tab's stories are on the page.
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);
    expect(playButtons(written)).toHaveLength(0);

    expect(playButtons(showTab(VIDEOS))).toHaveLength(14);
  });

  it("renders every original gallery photo in its own collection", () => {
    const Page = GalleryRoute.options.component!;
    renderPage(Page, "gallery");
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
