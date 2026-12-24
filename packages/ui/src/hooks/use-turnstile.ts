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

// Only shares a load that is still in flight: `window.turnstile` caches success, and a settled
// promise is forgotten so a later attempt without the API adds a fresh script.
let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = (reason: string) => {
      script.remove();
      reject(new Error(reason));
    };
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      loading = undefined;
      if (window.turnstile) resolve(window.turnstile);
      else fail("Turnstile unavailable");
    };
    script.onerror = () => {
      loading = undefined;
      fail("Turnstile failed to load");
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
  // Set when the script fails to load or the challenge errors; cleared by the next success.
  const [failed, setFailed] = useState(false);
  // Bumped by `reset` to reload the script after a load failure.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadTurnstile().then(
      (api) => {
        const element = container.current;
        if (cancelled || !element) return;
        setFailed(false);
        widget.current = api.render(element, {
          sitekey: siteKey,
          action,
          theme: "dark",
          // The compact widget is 150px wide, so the form still reflows at 320px and 400% zoom.
          size: "compact",
          "response-field": false,
          callback: (value: string) => {
            setToken(value);
            setFailed(false);
          },
          "expired-callback": () => setToken(""),
          "error-callback": () => {
            setToken("");
            setFailed(true);
          },
        });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
      setToken("");
    };
  }, [enabled, siteKey, action, attempt]);

  /** Starts a fresh check: resets the rendered widget, or reloads the script if it never loaded. */
  const reset = useCallback(() => {
    setToken("");
    setFailed(false);
    if (widget.current) window.turnstile?.reset(widget.current);
    else setAttempt((count) => count + 1);
  }, []);

  return { container, token, failed, reset };
}
