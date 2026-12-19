import type { PageContent } from "@bpf/content/content";
import { isLocalContentTestMode } from "@bpf/content/content-local.server";
import { fetchContentService } from "@bpf/content/content-service.server";

async function readPublished<T>(path: string): Promise<T> {
  const response = await fetchContentService(path);
  if (!response.ok) throw new Error(`Published content service responded ${response.status}.`);
  return response.json();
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
  return readPublished<{ title: string; slug: string }[]>("/api/internal/content/navigation");
}

export async function handlePublicContentImage(request: Request) {
  if (import.meta.env.DEV && isLocalContentTestMode()) {
    const images = await import("@bpf/content/published-image.server");
    return images.handlePublicContentImage(request);
  }
  const key = new URL(request.url).searchParams.get("key") ?? "";
  return fetchContentService(`/api/internal/content/image?key=${encodeURIComponent(key)}`);
}
