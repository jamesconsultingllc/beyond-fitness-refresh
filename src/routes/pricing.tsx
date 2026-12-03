import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHero } from "@/components/PageHero";
import { site, trainingPricing } from "@/lib/site";

const title = "Pricing | Beyond Physical Fitness";
const description =
  "Compare individual, partner and group personal training prices for 30-minute and one-hour sessions, plus consultations and youth and senior discounts.";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Pricing,
});

function BuyLink({ href, product }: { href: string; product: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-6 min-w-6 items-center justify-center underline underline-offset-4"
    >
      Buy<span className="sr-only"> {product} on Trainerize (opens in new tab)</span>
    </a>
  );
}

function Pricing() {
  return (
    <>
      <PageHero
        eyebrow="Invest in yourself"
        title="Training & pricing"
        intro="Choose individual attention, a training partner or the energy of a group. Compare monthly packages for 30-minute and one-hour sessions."
      />
      <section aria-labelledby="packages" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <p className="eyebrow">Personal training</p>
        <h2 id="packages" className="mt-3 text-4xl font-bold uppercase md:text-5xl">
          Find your fit
        </h2>
        <a
          href={site.packages}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-outline mt-6"
        >
          Price packages (PDF)<span className="sr-only"> (opens in new tab)</span>
        </a>
        <div className="mt-10 grid grid-cols-1 gap-10">
          {trainingPricing.packages.map((pkg) => (
            <section
              key={pkg.id}
              aria-labelledby={`${pkg.id}-title`}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="p-6">
                <h3 id={`${pkg.id}-title`} className="text-3xl font-bold uppercase">
                  {pkg.title}
                </h3>
                <p className="mt-2 text-muted-foreground">{pkg.description}</p>
              </div>
              <table className="w-full text-left text-sm">
                <caption className="px-3 pb-4 text-left font-semibold">{pkg.costLabel}</caption>
                <thead className="border-y border-border bg-accent">
                  <tr>
                    <th scope="col" className="px-3 py-4">
                      Sessions
                    </th>
                    <th scope="col" className="px-3 py-4">
                      Times per week
                    </th>
                    <th scope="col" className="px-3 py-4 text-right">
                      30 min
                    </th>
                    <th scope="col" className="px-3 py-4 text-right">
                      1 hour
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {pkg.plans.map((plan) => (
                    <tr key={plan.sessions}>
                      <th scope="row" className="px-3 py-4">
                        {plan.sessions}
                      </th>
                      <td className="px-3 py-4 text-muted-foreground">{plan.frequency}</td>
                      <td className="px-3 py-4 text-right font-semibold">
                        <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                          <span>{plan.halfHour}</span>
                          <BuyLink
                            href={plan.halfHourCheckout}
                            product={`${pkg.title}, ${plan.sessions} sessions, 30 minutes, ${plan.halfHour}`}
                          />
                        </span>
                      </td>
                      <td className="px-3 py-4 text-right font-semibold">
                        <span className="inline-flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                          <span>{plan.hour}</span>
                          <BuyLink
                            href={plan.hourCheckout}
                            product={`${pkg.title}, ${plan.sessions} sessions, 1 hour, ${plan.hour}`}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pkg.id === "individual" && (
                <p className="border-t border-border p-6 text-sm text-muted-foreground">
                  {trainingPricing.singleSession}{" "}
                  <BuyLink
                    href={trainingPricing.singleSessionCheckout}
                    product="a single individual session, 30 minutes, $49"
                  />
                </p>
              )}
            </section>
          ))}
        </div>
      </section>
      <section aria-labelledby="details" className="border-y border-border bg-accent">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 id="details" className="text-3xl font-bold uppercase">
            Good to know
          </h2>
          <dl className="mt-8 grid grid-cols-1 gap-8">
            {trainingPricing.notes.map((note) => (
              <div key={note.title}>
                <dt className="text-xl font-semibold">{note.title}</dt>
                <dd className="mt-2 text-muted-foreground">
                  {note.text}
                  {note.checkout && (
                    <>
                      {" "}
                      <BuyLink href={note.checkout} product={`${note.title}, $60`} />
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6">
        <h2 className="text-3xl font-bold uppercase">Ready to get started?</h2>
        <p className="mt-3 text-lg text-muted-foreground">
          Training is by appointment. Get in touch to choose the right package for your goals.
        </p>
        <Link to="/contact" className="btn-copper mt-6">
          Contact us
        </Link>
      </section>
    </>
  );
}
