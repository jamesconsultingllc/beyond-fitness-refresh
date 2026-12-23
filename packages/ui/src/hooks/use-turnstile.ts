import { useCallback, useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile unavailable"));
    script.onerror = () => {
      loading = undefined;
      script.remove();
      reject(new Error("Turnstile failed to load"));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Renders a Cloudflare Turnstile widget into `container` while `enabled`. Tokens are single-use,
 * so call `reset` after every submission attempt that keeps the page open.
 */
export function useTurnstile({
  enabled,
  siteKey,
  action,
}: {
  enabled: boolean;
  siteKey: string;
  action: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const widget = useRef<string | undefined>(undefined);
  const [token, setToken] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadTurnstile().then(
      (api) => {
        const element = container.current;
        if (cancelled || !element) return;
        setLoadFailed(false);
        widget.current = api.render(element, {
          sitekey: siteKey,
          action,
          theme: "dark",
          // The full widget is 300px wide; narrow phones get the compact one so the form reflows.
          size: element.clientWidth < 300 ? "compact" : "flexible",
          "response-field": false,
          callback: (value: string) => setToken(value),
          "expired-callback": () => setToken(""),
          "error-callback": () => setToken(""),
        });
      },
      () => {
        if (!cancelled) setLoadFailed(true);
      },
    );
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
      setToken("");
    };
  }, [enabled, siteKey, action]);

  const reset = useCallback(() => {
    setToken("");
    if (widget.current) window.turnstile?.reset(widget.current);
  }, []);

  return { container, token, loadFailed, reset };
}
