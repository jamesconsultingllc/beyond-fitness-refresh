# Beyond Fitness Refresh

I want to modernize my website https://beyondphysicalfitness.com You can use all assets you see on the website. Please use the color scheme. Make sure it's fully accessible. I will also be embedding a ECWID store

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/756b6188-3033-4d24-9564-75d83d1e0b7c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Legacy content

Public content from all six pages in the original site's sitemap is represented in
`src/lib/site.ts`: Home, About, Testimonials, Gallery, Contact, and Equipment.
The testimonials retain all 14 videos and 20 complete written stories. Matching
names link to the same video and full quote in an overlay instead of expanding
the card. Written-only stories also open in an overlay, keeping both sections
compact without moving the surrounding page.
Videos and written testimonials each have a separate continuously gliding carousel
with pause, previous/next, swipe, and their own button that switches between
**Show all** and **Carousel view** to reveal that section's
complete grid. All 20 quotes appear in the written section, including the quote
also paired with its video. Automatic movement stops on
interaction and is off by default for reduced-motion preferences.
Gallery collections preserve the original order: The Results (15), The Community
(38), and The Trainers (16). Equipment has its own 10-image collection.
As on the original site, Equipment is hidden from navigation but remains
available at `/equipment`.
Legacy `/home-page`, `/about-us`, and `/contact-us` links redirect permanently to
their refreshed pages.

The About page includes the original YouTube video, The Baby Spot's Twitter/X
post (with readable text and a source link if the embed is blocked), full trainer
biographies, and the price-packages PDF. Every video opens in an overlay and
stops playing when it is closed. Each scripture remains on its original
page. Images and downloads continue to use the original GoDaddy CDN.
The large home-page workout banner and Herbalife image are intentionally omitted;
the existing training and nutrition buttons remain.

The old chat is GoDaddy Website Builder's native messaging form, configured for
email notifications, with no Re:amaze brand configured. Its builder scripts are
not a standalone embed. Chat is intentionally deferred; no replacement or
unsupported GoDaddy submission endpoint is installed.

## Accessibility

Shop colors and single-choice admin controls use the shared Radix radio group
for arrow-key navigation, a single Tab stop and visible keyboard focus.
Changing colors resets size and quantity without replacing the focused control.
Quick sizes are independent toggle buttons, not mutually exclusive radios.
New-product validation announces errors, associates them with the relevant fields
and focuses the first invalid field.

Gallery descriptions in `src/lib/site.ts` are based on visual inspection of all
69 original photos. Review the actual image when updating its description; do not
infer identities or fitness outcomes from a filename.

Video embeds request captions by default. YouTube exposed English automatic
caption tracks for the About video and all 14 testimonial videos during the
November 2026 review. This does **not** establish their accuracy or completeness:
the owner still needs to review captions and provide corrected captions,
transcripts and audio descriptions where needed. Written testimonials are
separate stories, not verified video transcripts. External PDFs, social embeds,
linked services and third-party players need their own accessibility review;
the application tests do not certify those resources.

Run the keyboard, validation, gallery and media regression checks with
`bun run test src/test/accessibility-controls.test.tsx src/test/site-content.test.tsx`.

## Visual content editor

The owner's guide and exact preview/production Cloudflare setup are in
[`docs/content-editor.md`](docs/content-editor.md). The editor uses the existing
Cloudflare Access sign-in, D1 `CONTENT_DB`, and private R2 `CONTENT_IMAGES`.
No production migration or deployment is applied without owner approval.
