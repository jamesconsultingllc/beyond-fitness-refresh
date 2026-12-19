import type { PageContent } from "@bpf/content/content";
import { defaultNavigation } from "@bpf/content/content-seeds";
import { isLocalContentTestMode } from "@bpf/content/content-local.server";
import { fetchContentService } from "@bpf/content/content-service.server";

// Binding failures and response bodies stay in this adapter; callers see only a generic error.
async function readPublished<T>(path: string): Promise<T> {
  try {
    const response = await fetchContentService(path);
    if (response.ok) return (await response.json()) as T;
    console.error(`published content read failed (status ${response.status})`);
  } catch {
    console.error("published content read failed (service unreachable)");
  }
  throw new Error("Published content is unavailable.");
}

export async function getPublishedPage(slug: string) {
  if (import.meta.env.DEV && isLocalContentTestMode()) {
    const store = await import("@bpf/content/content-store.server");
    return store.getPublishedPage(slug);
  }
  return readPublished<{ content: PageContent; version: number } | null>(
    `/api/internal/content/page?slug=${encodeURIComponent(slug)}`,
  );
}

export async function getPublishedNavigation() {
  if (import.meta.env.DEV && isLocalContentTestMode()) {
    const store = await import("@bpf/content/content-store.server");
    return store.getPublishedNavigation();
  }
  // Navigation appears on every route, so an unavailable service mustn't take down the Shop.
  return readPublished<{ title: string; slug: string }[]>("/api/internal/content/navigation").catch(
    () => defaultNavigation(),
  );
}

export async function handlePublicContentImage(request: Request) {
  if (import.meta.env.DEV && isLocalContentTestMode()) {
    const images = await import("@bpf/content/published-image.server");
    return images.handlePublicContentImage(request);
  }
  const key = new URL(request.url).searchParams.get("key") ?? "";
  try {
    return await fetchContentService(`/api/internal/content/image?key=${encodeURIComponent(key)}`);
  } catch {
    console.error("published image read failed (service unreachable)");
    return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
