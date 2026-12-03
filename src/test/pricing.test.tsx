import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { seedPages } from "@/lib/content-seeds";
import { createRouter, RouterContextProvider } from "@tanstack/react-router";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import { Route as HomeRoute } from "@/routes/index";
import { Route as PricingRoute } from "@/routes/pricing";
import { Route as AboutRoute } from "@/routes/about";

afterEach(cleanup);

function renderPage(route: typeof HomeRoute | typeof PricingRoute | typeof AboutRoute) {
  const queryClient = new QueryClient();
  for (const content of Object.values(seedPages)) {
    queryClient.setQueryData(["published-page", content.slug], { content, version: 1 });
  }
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

describe("Personal training pricing", () => {
  it("shows all monthly packages with the correct session durations and per-person labels", () => {
    renderPage(PricingRoute);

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
    ];
    expect(tables).toHaveLength(3);
    tables.forEach((table, index) => {
      expect(within(table).getByRole("columnheader", { name: "30 min" })).toBeInTheDocument();
      expect(within(table).getByRole("columnheader", { name: "1 hour" })).toBeInTheDocument();
      const rows = within(table).getAllByRole("row").slice(1);
      expect(rows.map((row) => Array.from(row.children, (cell) => cell.textContent))).toEqual(
        expectedRows[index],
      );
    });
    expect(tables[0]).toHaveAccessibleName("Monthly cost");
    expect(tables[1]).toHaveAccessibleName("Monthly cost per person");
    expect(tables[2]).toHaveAccessibleName("Monthly cost per person");
    expect(screen.getByText(/single individual.*\$49 \(30 minutes only\)/)).toBeInTheDocument();
    expect(screen.getByText("Measurement consultations are $60.")).toBeInTheDocument();
    expect(screen.getByText(/10% off.*under 18.*over 64/)).toBeInTheDocument();
    expect(screen.getByText(/minimum \$10.*per session, per person.*off-site/)).toBeInTheDocument();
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
