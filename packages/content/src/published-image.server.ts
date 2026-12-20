import { readBinding } from "@bpf/shared/env.server";
import { isLocalContentTestMode, localImageBucket } from "./content-local.server";
import { contentDatabase, imageReferenced } from "./content-store.server";

type ImageBucket = {
  put: (
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ) => Promise<unknown>;
  get: (key: string) => Promise<{
    arrayBuffer: () => Promise<ArrayBuffer>;
    httpMetadata?: { contentType?: string };
  } | null>;
};

export const keyPattern = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
export const contentTypes = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

export function bucket() {
  return (
    readBinding<ImageBucket>("CONTENT_IMAGES") ??
    (import.meta.env.DEV && isLocalContentTestMode() ? localImageBucket() : undefined)
  );
}

const missing = () =>
  Response.json(
    { error: "Photo not found." },
    {
      status: 404,
      headers: { "cache-control": "no-store, private" },
    },
  );

export async function handlePublicContentImage(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!keyPattern.test(key)) return missing();
  const images = bucket();
  if (!images || !contentDatabase()) return missing();
  // A draft-only key is never enough: the live version itself must reference this exact photo.
  if (!(await imageReferenced(key, false))) return missing();
  const object = await images.get(key);
  if (!object) return missing();
  const extension = key.split(".").pop() as keyof typeof contentTypes;
  return new Response(await object.arrayBuffer(), {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? contentTypes[extension],
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
