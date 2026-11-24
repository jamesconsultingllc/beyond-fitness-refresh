import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { PageHero } from "@/components/PageHero";
import { site } from "@/lib/site";

export const Route = createFileRoute("/contact")({
  head: () => ({ meta: [ { title: "Contact Us | Beyond Physical Fitness" }, { name: "description", content: "Reach Beyond Physical Fitness in Duncanville, TX. Call 214-455-7851 or send a message — training by appointment." }, { property: "og:title", content: "Contact Us | Beyond Physical Fitness" }, { property: "og:description", content: "Reach Beyond Physical Fitness in Duncanville, TX. Call 214-455-7851 or send a message — training by appointment." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" } ] }),
  component: Contact,
});

const field = "mt-2 block w-full min-h-12 rounded-md border border-input bg-background px-4 text-foreground placeholder:text-muted-foreground";

function Contact() {
  const [msg, setMsg] = useState("");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const body = `Name: ${d.get("name")}\nEmail: ${d.get("email")}\nPhone: ${d.get("phone")}\n\n${d.get("message")}`;
    window.location.href = `mailto:${site.email}?subject=${encodeURIComponent("Website inquiry")}&body=${encodeURIComponent(body)}`;
    setMsg("Your email app should now open with your message ready to send.");
  }
  return (
    <>
      <PageHero eyebrow="Get in touch" title="Contact us" intro="Training is by appointment. Drop us a line and we'll get back to you." />
      <section className="mx-auto grid max-w-7xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[3fr_2fr]">
        <form onSubmit={submit} className="rounded-xl border border-border bg-card p-6 md:p-8" aria-labelledby="form-title">
          <h2 id="form-title" className="text-3xl font-bold uppercase">Drop us a line</h2>
          <p className="mt-1 text-sm text-muted-foreground">Fields marked * are required.</p>
          <div className="mt-6 grid gap-5 sm:grid-cols-2">
            <div><label htmlFor="name" className="font-semibold">Name *</label><input id="name" name="name" required autoComplete="name" className={field} /></div>
            <div><label htmlFor="email" className="font-semibold">Email *</label><input id="email" name="email" type="email" required autoComplete="email" className={field} /></div>
            <div className="sm:col-span-2"><label htmlFor="phone" className="font-semibold">Phone</label><input id="phone" name="phone" type="tel" autoComplete="tel" className={field} /></div>
            <div className="sm:col-span-2"><label htmlFor="message" className="font-semibold">Message</label><textarea id="message" name="message" rows={5} className={`${field} py-3`} /></div>
          </div>
          <button type="submit" className="btn-copper mt-6">Send message</button>
          <p role="status" aria-live="polite" className="mt-4 text-sm text-muted-foreground">{msg}</p>
        </form>
        <div className="space-y-8">
          <div>
            <h2 className="eyebrow">Beyond Physical Fitness</h2>
            <address className="mt-3 space-y-2 text-lg not-italic">
              <p>{site.address}</p>
              <p><a href={site.phoneHref} className="underline underline-offset-4">{site.phone}</a></p>
              <p><a href={`mailto:${site.email}`} className="break-all underline underline-offset-4">{site.email}</a></p>
            </address>
          </div>
          <div>
            <h2 className="eyebrow">Hours</h2>
            <p className="mt-3 text-lg">By appointment</p>
          </div>
        </div>
      </section>
    </>
  );
}
