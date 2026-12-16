import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContentRenderer } from "@/components/content/ContentRenderer";
import { seedPages } from "@/lib/content-seeds";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function fillForm() {
  render(<ContentRenderer content={seedPages["contact"]!} />);
  fireEvent.change(screen.getByLabelText("Name *"), { target: { value: "Website Visitor" } });
  fireEvent.change(screen.getByLabelText("Email *"), { target: { value: "visitor@example.com" } });
  fireEvent.change(screen.getByLabelText("Message *"), { target: { value: "Training inquiry" } });
  return screen.getByRole("form", { name: "Drop us a line" });
}

describe("Contact form sending", () => {
  it("announces pending and confirmed acceptance, keeps focus and prevents duplicate submissions", async () => {
    let accept!: (value: Response) => void;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          accept = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const form = fillForm();
    const button = screen.getByRole("button", { name: "Send message" });
    button.focus();
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      "/api/contact",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          name: "Website Visitor",
          email: "visitor@example.com",
          phone: "",
          message: "Training inquiry",
        }),
      }),
    );
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Sending your message");
    accept(Response.json({ success: true }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("will be in touch with you soon"),
    );
    expect(button).toHaveAttribute("aria-disabled", "false");
    expect(button).toHaveFocus();
  });

  it.each([429, 502, 503])("retains input and allows retry after HTTP %s", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ error: "Failure" }, { status })),
    );
    const form = fillForm();
    fireEvent.submit(form);
    await waitFor(() =>
      expect(screen.getByRole("button")).toHaveAttribute("aria-disabled", "false"),
    );
    expect(screen.getByLabelText("Message *")).toHaveValue("Training inquiry");
    expect(screen.getByLabelText("Email *")).toHaveValue("visitor@example.com");
    expect(screen.getByRole("status")).not.toHaveTextContent("will be in touch with you soon");
    expect(screen.getByRole("status")).toHaveTextContent(
      status === 429 ? "wait a minute" : status === 503 ? "unavailable" : "couldn't confirm",
    );
  });

  it.each(["network", "unexpected response"])(
    "does not claim success after %s",
    async (failure) => {
      const fetch =
        failure === "network"
          ? vi.fn().mockRejectedValue(new Error("Offline"))
          : vi.fn().mockResolvedValue(Response.json({}));
      vi.stubGlobal("fetch", fetch);
      const form = fillForm();
      fireEvent.submit(form);
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("couldn't confirm"));
      expect(screen.getByLabelText("Message *")).toHaveValue("Training inquiry");
    },
  );

  it("associates validation errors and focuses the first invalid field without sending", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const form = fillForm();
    const name = screen.getByLabelText("Name *");
    fireEvent.change(name, { target: { value: "   " } });
    fireEvent.submit(form);
    expect(fetch).not.toHaveBeenCalled();
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter your name.");
    fireEvent.change(name, { target: { value: "Corrected" } });
    expect(name).not.toHaveAttribute("aria-invalid");
  });
});
