import { useEffect, useRef } from "react";

export function SocialPost({ url, text }: { url: string; text: string }) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const load = () => {
      const twitter = (
        window as Window & { twttr?: { widgets?: { load: (node: HTMLElement) => void } } }
      ).twttr;
      twitter?.widgets?.load(element);
    };
    let script = document.querySelector<HTMLScriptElement>(
      'script[src="https://platform.twitter.com/widgets.js"]',
    );
    if (!script) {
      script = document.createElement("script");
      script.src = "https://platform.twitter.com/widgets.js";
      script.async = true;
      document.body.append(script);
    }
    script.addEventListener("load", load);
    load();
    return () => script?.removeEventListener("load", load);
  }, []);
  return (
    <div
      ref={container}
      className="flex min-w-0 justify-center [&_.twitter-tweet]:!m-0 [&_iframe]:!max-w-full"
    >
      <blockquote
        className="twitter-tweet"
        data-dnt="true"
        data-theme="dark"
        data-conversation="none"
        data-width="550"
      >
        <p className="text-lg leading-relaxed">{text}</p>
        <a
          className="mt-4 inline-block text-copper underline underline-offset-4"
          href={url}
          target="_blank"
          rel="noopener noreferrer"
        >
          The Baby Spot · February 18, 2022<span className="sr-only"> on X (opens in new tab)</span>
        </a>
      </blockquote>
    </div>
  );
}
