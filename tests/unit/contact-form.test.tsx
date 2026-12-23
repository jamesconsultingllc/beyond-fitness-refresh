import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContentRenderer } from "@bpf/ui/content/ContentRenderer";
import { seedPages } from "@bpf/content/content-seeds";

type WidgetOptions = {
  size: string;
  callback: (token: string) => void;
  "error-callback": () => void;
};

const turnstile = {
  render: vi.fn((_element: HTMLElement, options: WidgetOptions): string => {
    options.callback("test-token");
    return "widget-1";
  }),
  reset: vi.fn(),
  remove: vi.fn(),
};

beforeEach(() => {
  turnstile.render.mockClear();
  turnstile.reset.mockClear();
  turnstile.remove.mockClear();
  vi.stubGlobal("turnstile", turnstile);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function fillForm() {
  render(<ContentRenderer content={seedPages["contact"]!} />);
  fireEvent.change(screen.getByLabelText("Name *"), { target: { value: "Website Visitor" } });
  fireEvent.change(screen.getByLabelText("Email *"), { target: { value: "visitor@example.com" } });
  fireEvent.change(screen.getByLabelText("Message *"), { target: { value: "Training inquiry" } });
  await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
  return screen.getByRole("form", { name: "Drop us a line" });
}

describe("Contact form sending", () => {
  it("announces pending, then replaces the form with a focused confirmation so it cannot be sent twice", async () => {
    let accept!: (value: Response) => void;
    const fetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          accept = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetch);
    const form = await fillForm();
    const button = screen.getByRole("button", { name: "Send message" });
    button.focus();
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith(
      "/api/contact",
      expect.objectContaining({
        method: "POST",
        headers: { "content-type": "application/json", "cf-turnstile-response": "test-token" },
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
    const heading = await screen.findByRole("heading", { name: "Thanks for reaching out!" });
    expect(heading).toHaveFocus();
    expect(heading).toHaveAccessibleDescription(/in touch with you soon.*visitor@example\.com/);
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send message" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Send another message" }));
    expect(screen.getByLabelText("Name *")).toHaveFocus();
    for (const label of ["Name *", "Email *", "Phone", "Message *"]) {
      expect(screen.getByLabelText(label)).toHaveValue("");
    }
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each([403, 429, 502, 503])("retains input and allows retry after HTTP %s", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ error: "Failure" }, { status })),
    );
    const form = await fillForm();
    fireEvent.submit(form);
    await waitFor(() =>
      expect(screen.getByRole("button")).toHaveAttribute("aria-disabled", "false"),
    );
    expect(screen.getByLabelText("Message *")).toHaveValue("Training inquiry");
    expect(screen.getByLabelText("Email *")).toHaveValue("visitor@example.com");
    expect(screen.queryByText("Thanks for reaching out!")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      {
        403: "couldn't verify this message",
        429: "wait a minute",
        502: "couldn't confirm",
        503: "unavailable",
      }[status]!,
    );
    // Turnstile tokens are single-use, so every attempt gets a fresh check.
    expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
  });

  it("waits for the security check instead of sending without a token", async () => {
    turnstile.render.mockImplementationOnce(() => "widget-1");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    fireEvent.submit(await fillForm());
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("wait for the security check");
  });

  it("uses the compact widget so the form reflows at any width", async () => {
    await fillForm();
    expect(turnstile.render).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      expect.objectContaining({ size: "compact", action: "contact" }),
    );
  });

  it("announces security check failures as they happen and clears them on recovery", async () => {
    let options!: WidgetOptions;
    turnstile.render.mockImplementationOnce((_element, widgetOptions) => {
      options = widgetOptions;
      return "widget-1";
    });
    const fetch = vi.fn().mockResolvedValue(Response.json({ success: true }));
    vi.stubGlobal("fetch", fetch);
    const form = await fillForm();
    act(() => options["error-callback"]());
    expect(screen.getByRole("status")).toHaveTextContent("security check couldn't complete");
    act(() => options.callback("recovered-token"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();

    act(() => options["error-callback"]());
    fireEvent.submit(form);
    expect(fetch).not.toHaveBeenCalled();
    expect(turnstile.reset).toHaveBeenCalledWith("widget-1");
    expect(screen.getByRole("status")).toHaveTextContent("wait for the security check");
    act(() => options.callback("retry-token"));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.submit(form);
    expect(fetch).toHaveBeenCalledWith(
      "/api/contact",
      expect.objectContaining({
        headers: expect.objectContaining({ "cf-turnstile-response": "retry-token" }),
      }),
    );
    await screen.findByRole("heading", { name: "Thanks for reaching out!" });
  });

  it.each([
    ["fails to load", (script: HTMLScriptElement) => fireEvent.error(script)],
    ["loads without the Turnstile API", (script: HTMLScriptElement) => fireEvent.load(script)],
  ])("reloads the Turnstile script after it %s", async (_case, failLoad) => {
    vi.stubGlobal("turnstile", undefined);
    const scripts = () =>
      [...document.head.querySelectorAll<HTMLScriptElement>("script")].filter((script) =>
        script.src.startsWith("https://challenges.cloudflare.com/turnstile/"),
      );
    render(<ContentRenderer content={seedPages["contact"]!} />);
    fireEvent.change(screen.getByLabelText("Name *"), { target: { value: "Website Visitor" } });
    fireEvent.change(screen.getByLabelText("Email *"), {
      target: { value: "visitor@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Message *"), { target: { value: "Training inquiry" } });
    await waitFor(() => expect(scripts()).toHaveLength(1));
    failLoad(scripts()[0]!);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("security check couldn't complete"),
    );
    expect(scripts()).toHaveLength(0);

    fireEvent.submit(screen.getByRole("form", { name: "Drop us a line" }));
    await waitFor(() => expect(scripts()).toHaveLength(1));
    vi.stubGlobal("turnstile", turnstile);
    fireEvent.load(scripts()[0]!);
    await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement());
    scripts().forEach((script) => script.remove());
  });

  it("does not load Turnstile in the editor preview", () => {
    render(<ContentRenderer content={seedPages["contact"]!} mode="draft" />);
    expect(turnstile.render).not.toHaveBeenCalled();
  });

  it.each(["network", "unexpected response"])(
    "does not claim success after %s",
    async (failure) => {
      const fetch =
        failure === "network"
          ? vi.fn().mockRejectedValue(new Error("Offline"))
          : vi.fn().mockResolvedValue(Response.json({}));
      vi.stubGlobal("fetch", fetch);
      const form = await fillForm();
      fireEvent.submit(form);
      await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("couldn't confirm"));
      expect(screen.getByLabelText("Message *")).toHaveValue("Training inquiry");
    },
  );

  it("associates validation errors and focuses the first invalid field without sending", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const form = await fillForm();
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
