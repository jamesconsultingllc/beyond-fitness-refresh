import { AdminApiError } from "./admin-api";
import type { EditorPayload, PageContent, PageSummary } from "@bpf/content/content";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new AdminApiError("Your admin sign-in expired. Reload to sign in again.", 401);
  }
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok)
    throw new AdminApiError(body.error ?? `Request failed (${response.status})`, response.status);
  return body as T;
}

export const fetchContentPages = () =>
  request<{ user: string; pages: PageSummary[] }>("/api/admin/content");
export const fetchEditorPage = (id: string) =>
  request<EditorPayload>(`/api/admin/content?id=${encodeURIComponent(id)}`);
export const fetchVersion = (id: string, version: number) =>
  request<{ content: PageContent }>(
    `/api/admin/content?id=${encodeURIComponent(id)}&version=${version}`,
  );
export const saveDraft = (id: string, content: PageContent, expectedRevision: number) =>
  request<EditorPayload>("/api/admin/content", {
    method: "POST",
    body: JSON.stringify({ action: "save", id, content, expectedRevision }),
  });
export const publishDraft = (id: string, expectedRevision: number) =>
  request<{ version: number; slug: string; publishedAt: string }>("/api/admin/content", {
    method: "POST",
    body: JSON.stringify({ action: "publish", id, expectedRevision }),
  });
export const restoreVersion = (id: string, version: number, expectedRevision: number) =>
  request<EditorPayload>("/api/admin/content", {
    method: "POST",
    body: JSON.stringify({ action: "restore", id, version, expectedRevision }),
  });
export const createPage = (content: PageContent) =>
  request<{ id: string }>("/api/admin/content", {
    method: "POST",
    body: JSON.stringify({ action: "create", content }),
  });
export const verifyPublished = (id: string, version: number) =>
  request<{ confirmed: boolean; publicUrl: string }>("/api/admin/content", {
    method: "POST",
    body: JSON.stringify({ action: "verify", id, version }),
  });

export const fetchContentMedia = () =>
  request<{ sources: string[] }>("/api/admin/content/image?list=1");

export async function uploadContentImage(photo: Blob) {
  const form = new FormData();
  form.append("photo", photo, "photo");
  let response: Response;
  try {
    response = await fetch("/api/admin/content/image", {
      method: "POST",
      body: form,
      credentials: "same-origin",
    });
  } catch {
    throw new AdminApiError("Your admin sign-in expired. Reload to sign in again.", 401);
  }
  const body = (await response.json().catch(() => ({}))) as { src?: string; error?: string };
  if (!response.ok || !body.src)
    throw new AdminApiError(body.error ?? "Photo upload failed.", response.status);
  return body.src;
}
