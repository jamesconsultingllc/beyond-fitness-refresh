import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ContentRenderer } from "@bpf/ui/content/ContentRenderer";
import { seedPages } from "@bpf/content/content-seeds";
import { pageContentSchema, type PageContent } from "@bpf/content/content";
import { createRouter, RouterContextProvider } from "@tanstack/react-router";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "../../apps/public/src/routeTree.gen";
import { Route as HomeRoute } from "../../apps/public/src/routes/index";
import { Route as PricingRoute } from "../../apps/public/src/routes/pricing";
import { Route as AboutRoute } from "../../apps/public/src/routes/about";

afterEach(cleanup);

function renderPage(
  route: typeof HomeRoute | typeof PricingRoute | typeof AboutRoute,
  pricing?: PageContent,
) {
  const queryClient = new QueryClient();
  for (const content of Object.values(seedPages)) {
    queryClient.setQueryData(["published-page", content.slug], { content, version: 1 });
  }
  if (pricing)
    queryClient.setQueryData(["published-page", "/pricing"], { content: pricing, version: 1 });
  const router = createRouter({ routeTree, context: { queryClient } });
  const Component = route.options.component;
  if (!Component) throw new Error("Page component is missing");
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterContextProvider router={router}>
        <Component />
      </RouterContextProvider>
    </QueryClientProvider>,
  );
}

function packageSummary(name: string) {
  const summary = screen.getByRole("heading", { name, level: 3 }).closest("summary");
  if (!summary) throw new Error(`Missing pricing accordion for ${name}`);
  return summary;
}

function openPackages() {
  for (const name of ["Individual", "Partner", "Group"]) fireEvent.click(packageSummary(name));
}

describe("Personal training pricing", () => {
  it("keeps the correct photo with each collapsed package and lets visitors compare open packages", () => {
    const pricing = pageContentSchema.parse(seedPages["pricing"]);
    const section = pricing.sections.find((item) => item.type === "pricing");
    if (!section) throw new Error("Pricing section is missing");
    section.packages.reverse();
    const group = section.packages.find((pkg) => pkg.id === "group");
    if (!group) throw new Error("Group package is missing");
    group.title = "Small group";
    renderPage(PricingRoute, pricing);

    for (const pkg of section.packages) {
      const summary = packageSummary(pkg.title);
      expect(summary.closest("details")).not.toHaveAttribute("open");
      expect(summary.querySelector("img")).toHaveAttribute("src", `/images/pricing/${pkg.id}.jpg`);
      expect(summary.querySelector("img")).toHaveAttribute("alt", "");
      expect(screen.getByText(pkg.description)).not.toBeVisible();
    }

    const individual = packageSummary("Individual");
    const partner = packageSummary("Partner");
    fireEvent.click(individual);
    fireEvent.click(partner);
    const individualTable = screen.getByRole("region", { name: "Individual pricing table" });
    const partnerTable = screen.getByRole("region", { name: "Partner pricing table" });
    expect(individualTable).toBeVisible();
    expect(partnerTable).toBeVisible();
    fireEvent.click(individual);
    expect(individualTable).not.toBeVisible();
    expect(partnerTable).toBeVisible();
  });

  it("can open package details while selecting the pricing section in the editor", () => {
    const select = vi.fn();
    const page = pageContentSchema.parse(seedPages["pricing"]);
    const section = page.sections.find((item) => item.type === "pricing");
    if (!section) throw new Error("Pricing section is missing");
    render(
      <ContentRenderer
        content={{ ...page, sections: [section] }}
        mode="draft"
        onSelectTarget={select}
      />,
    );

    fireEvent.click(packageSummary("Partner"));
    expect(select).toHaveBeenCalledWith({ sectionId: section.id });
    expect(screen.getByText("Personal training with a partner.")).toBeVisible();
  });

  it("shows all monthly packages with the correct session durations and per-person labels", () => {
    renderPage(PricingRoute);
    openPackages();

    expect(screen.getByRole("link", { name: /Price packages \(PDF\)/ })).toHaveAttribute(
      "target",
      "_blank",
    );
    const tables = screen.getAllByRole("table");
    const expectedRows = [
      [
        ["4", "Once", "$175", "$313"],
        ["8", "Twice", "$304", "$548"],
        ["12", "Three times", "$391", "$705"],
      ],
      [
        ["8", "Twice", "$218", "$391"],
        ["12", "Three times", "$288", "$517"],
      ],
      [
        ["8", "Twice", "$191", "$345"],
        ["12", "Three times", "$248", "$446"],
      ],
    ] as const;
    expect(tables).toHaveLength(3);
    tables.forEach((table, index) => {
      expect(within(table).getByRole("columnheader", { name: "30 min" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "1 hour" })).toBeInTheDocument();
      const rows = within(table).getAllByRole("row").slice(1);
      rows.forEach((row, rowIndex) => {
        const expected = expectedRows[index]?.[rowIndex];
        if (!expected) throw new Error("Unexpected pricing row");
        const [sessions, frequency, halfHour, hour] = expected;
        expect(within(row).getByRole("rowheader")).toHaveTextContent(sessions);
        expect(within(row).getByRole("cell", { name: frequency })).toBeInTheDocument();
        expect(within(row).getByText(halfHour)).toBeInTheDocument();
        expect(within(row).getByText(hour)).toBeInTheDocument();
      });
    });
    expect(tables[0]).toHaveAccessibleName("Monthly cost");
    expect(tables[1]).toHaveAccessibleName("Monthly cost per person");
    expect(tables[2]).toHaveAccessibleName("Monthly cost per person");
    expect(screen.getByText(/single individual.*\$49 \(30 minutes only\)/)).toBeInTheDocument();
    expect(screen.getByText("Measurement consultations are $60.")).toBeInTheDocument();
    expect(screen.getByText(/10% off.*under 18.*over 64/)).toBeInTheDocument();
    expect(screen.getByText(/minimum \$10.*per session, per person.*off-site/)).toBeInTheDocument();
  });

  it("links only the listed products to their distinct Trainerize checkouts", () => {
    renderPage(PricingRoute, pageContentSchema.parse(seedPages["pricing"]));
    openPackages();

    const expectedProducts = [
      ["Individual, 4 sessions, 30 minutes, $175", "30a6b526321b4acda400c67ece8eda0b"],
      ["Individual, 4 sessions, 1 hour, $313", "aaf37901163b4bb6ad12c727941b40ed"],
      ["Individual, 8 sessions, 30 minutes, $304", "a422f90bd2164281af973b35e0d30311"],
      ["Individual, 8 sessions, 1 hour, $548", "976b1b9d3e244ad5bae6f3531cb3f7ba"],
      ["Individual, 12 sessions, 30 minutes, $391", "7082d8bb2af74793974aa574b1a2f44d"],
      ["Individual, 12 sessions, 1 hour, $705", "c82d2b72091c49ffa6ea4773cd85df5a"],
      ["Partner, 8 sessions, 30 minutes, $218", "5f653d0b2a9c40b6a2bc08f5f9b09e88"],
      ["Partner, 8 sessions, 1 hour, $391", "c96bac7cc2ab4a5c86a0ead6f899ebb3"],
      ["Partner, 12 sessions, 30 minutes, $288", "ef4aca033bd94d4c827701807ab3b164"],
      ["Partner, 12 sessions, 1 hour, $517", "937c483dfc6c4d74aba25ad727bdad11"],
      ["Group, 8 sessions, 30 minutes, $191", "b00c68e8cf8b474da268f9c9de29d3ba"],
      ["Group, 8 sessions, 1 hour, $345", "faba2e4b305d4477bea3f46b94f81a1e"],
      ["Group, 12 sessions, 30 minutes, $248", "4c9796704ba04cacbe1ff80da2d5bb05"],
      ["Group, 12 sessions, 1 hour, $446", "e8b131de9c0f4a4f891fef7130849c17"],
      ["a single individual session, 30 minutes, $49", "7c90d406e18842ddb65371025b394ef1"],
      ["Measurement consultations, $60", "433c0441ffae43e68b216309caadcf77"],
    ];
    const links = screen.getAllByRole("link", { name: /^Buy / });
    expect(links).toHaveLength(expectedProducts.length);

    expectedProducts.forEach(([product, guid]) => {
      const href = `https://www.trainerize.me/checkout/beyondphysicalfitness/Natasha.Renette?planGUID=${guid}&mode=checkout`;
      const link = links.find((item) => item.getAttribute("href") === href);
      expect(link).toHaveAccessibleName(`Buy ${product} on Trainerize (opens in new tab)`);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    });

    screen.getAllByRole("table").forEach((table) => {
      within(table)
        .getAllByRole("row")
        .slice(1)
        .forEach((row) => {
          within(row)
            .getAllByRole("cell")
            .forEach((cell, index) => {
              if (index === 1) {
                expect(within(cell).getByRole("link")).toHaveAccessibleName(/30 minutes/);
              } else if (index === 2) {
                expect(within(cell).getByRole("link")).toHaveAccessibleName(/1 hour/);
              }
            });
        });
    });
  });

  it("does not offer a mismatched checkout when saved pricing content changes", () => {
    const pricing = pageContentSchema.parse(seedPages["pricing"]);
    const section = pricing.sections.find((item) => item.type === "pricing");
    if (!section || section.type !== "pricing") throw new Error("Pricing section is missing");
    const individual = section.packages.find((pkg) => pkg.id === "individual");
    const plan = individual?.plans.find((item) => item.sessions === 4);
    const consultation = section.notes.find((note) => note.title === "Measurement consultations");
    if (!plan || !consultation) throw new Error("Pricing content is missing");
    plan.halfHour = "$200";
    section.singleSession = "A single session is $55.";
    consultation.text = "Measurement consultations are $65.";

    renderPage(PricingRoute, pricing);
    fireEvent.click(packageSummary("Individual"));
    expect(
      screen.queryByRole("link", { name: /Individual, 4 sessions, 30 minutes/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Individual, 4 sessions, 1 hour/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /single individual session/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Measurement consultations/ }),
    ).not.toBeInTheDocument();
  });

  it("directs package inquiries to pricing and keeps PDF links out of the current tab", () => {
    renderPage(HomeRoute);

    expect(screen.getByRole("link", { name: "View pricing & packages" })).toHaveAttribute(
      "href",
      "/pricing",
    );
    for (const name of ["Liability waiver", "BPF application"]) {
      const link = screen.getByRole("link", { name: new RegExp(name) });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link).toHaveAccessibleName(new RegExp("opens in new tab"));
    }
  });

  it("keeps pricing packages off the About page", () => {
    renderPage(AboutRoute);

    expect(screen.getByRole("heading", { name: "Meet the trainers" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByText(/Monthly cost/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /price packages/i })).not.toBeInTheDocument();
  });
});
