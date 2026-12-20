import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { defaultPageTheme, newSection } from "@bpf/content/content";
import { createPage } from "../../../lib/content-api";
import { Field, fieldClass } from "../../../components/admin/form";

export const Route = createFileRoute("/admin/content/new")({
  head: () => ({
    meta: [
      { title: "Create page | Beyond Physical Fitness" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Create a website page from pre-styled sections." },
      { property: "og:title", content: "Create page | Beyond Physical Fitness" },
      { property: "og:description", content: "Private website content editor." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NewPage,
});

function NewPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [navigation, setNavigation] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const slug = `/pages/${address
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")}`;
    try {
      const result = await createPage({
        title: title.trim(),
        slug,
        description: description.trim(),
        navigation,
        theme: defaultPageTheme,
        sections: [
          {
            ...newSection("header", crypto.randomUUID()),
            type: "header",
            eyebrow: "Beyond Physical Fitness",
            title: title.trim(),
            intro: description.trim(),
          },
        ],
      });
      await navigate({ to: "/admin/content/$pageId", params: { pageId: result.id } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The page could not be created.");
      setBusy(false);
    }
  }
  return (
    <section className="max-w-2xl" aria-labelledby="new-page-heading">
      <p className="eyebrow">Website content</p>
      <h1 id="new-page-heading" className="mt-2 text-4xl font-bold uppercase">
        Create a page
      </h1>
      <p className="mt-3 text-muted-foreground">
        Start with a page header, then add and arrange sections in the editor. Nothing becomes
        public until you publish.
      </p>
      <form
        onSubmit={(event) => void submit(event)}
        className="mt-8 space-y-6 rounded-xl border border-border bg-card p-6"
      >
        <Field label="Page title" htmlFor="page-title">
          <input
            id="page-title"
            required
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={fieldClass}
          />
        </Field>
        <Field
          label="Public address"
          htmlFor="page-address"
          hint="The page will be at /pages/your-address. Existing routes are protected from collisions."
        >
          <div className="flex items-center">
            <span className="flex h-11 items-center rounded-l-md border border-r-0 border-border px-3 text-muted-foreground">
              /pages/
            </span>
            <input
              id="page-address"
              required
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              className={`${fieldClass} rounded-l-none`}
            />
          </div>
        </Field>
        <Field label="Search description" htmlFor="page-description">
          <textarea
            id="page-description"
            required
            maxLength={300}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={`${fieldClass} h-auto min-h-24 py-3`}
          />
        </Field>
        <label className="flex min-h-12 items-center gap-3">
          <input
            type="checkbox"
            checked={navigation}
            onChange={(event) => setNavigation(event.target.checked)}
            className="size-5 accent-copper"
          />
          <span>Add this page to navigation when published</span>
        </label>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="btn-copper disabled:opacity-50">
          {busy ? "Creating draft…" : "Create draft"}
        </button>
      </form>
    </section>
  );
}
