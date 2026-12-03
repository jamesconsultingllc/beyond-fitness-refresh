import { requireAdmin } from "./admin-auth.server";
import { MAX_PHOTO_BYTES, sniffImageType } from "./admin-photo.server";
import { contentDatabase, imageReferenced } from "./content-store.server";
import { readBinding } from "./stripe.server";
import { isLocalContentTestMode, localImageBucket } from "./content-local.server";

type R2Object = {
  arrayBuffer: () => Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
};
type ImageBucket = {
  put: (key: string, value: Uint8Array, options: { httpMetadata: { contentType: string } }) => Promise<unknown>;
  get: (key: string) => Promise<R2Object | null>;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store, private" },
  });
const keyPattern = /^[a-f0-9-]{36}\.(jpg|png|webp)$/;
const contentTypes = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

function bucket() {
  return readBinding<ImageBucket>("CONTENT_IMAGES") ?? (isLocalContentTestMode() ? localImageBucket() : undefined);
}

function missingBucket() {
  return json(
    { error: "Photo storage is not connected. Bind CONTENT_IMAGES to the R2 bucket named in the setup guide." },
    503,
  );
}

export async function handleAdminContentImage(request: Request, deps: { auth?: typeof requireAdmin } = {}) {
  const user = await (deps.auth ?? ((r: Request) => requireAdmin(r, undefined, ["multipart/form-data"])))(request);
  if (user instanceof Response) return user;
  if (!contentDatabase()) return json({ error: "Content storage is not connected. Bind CONTENT_DB first." }, 503);
  const images = bucket();
  if (!images) return missingBucket();
  if (request.method === "GET") {
    if (new URL(request.url).searchParams.get("list") === "1") {
      const db = contentDatabase();
      if (!db) return json({ error: "Content storage is unavailable." }, 503);
      const rows = await db.prepare("SELECT key FROM content_media ORDER BY uploaded_at DESC").all<{ key: string }>();
      const references = await db.prepare("SELECT draft_json AS content_json FROM pages WHERE draft_json IS NOT NULL UNION ALL SELECT content_json FROM page_versions").all<{ content_json: string }>();
      const sources = new Set(rows.results.map(row => `r2:${row.key}`));
      for (const row of references.results) {
        const walk = (value: unknown) => {
          if (!value || typeof value !== "object") return;
          if (Array.isArray(value)) { value.forEach(walk); return; }
          const object = value as Record<string, unknown>;
          if (typeof object["src"] === "string" && typeof object["alt"] === "string") sources.add(object["src"]);
          Object.values(object).forEach(walk);
        };
        walk(JSON.parse(row.content_json));
      }
      return json({ sources: [...sources] });
    }
    const key = new URL(request.url).searchParams.get("key") ?? "";
    if (!keyPattern.test(key)) return json({ error: "Photo not found." }, 404);
    const db = contentDatabase();
    const uploaded = db ? await db.prepare("SELECT key FROM content_media WHERE key = ?").bind(key).first<{ key: string }>() : null;
    if (!uploaded && !(await imageReferenced(key, true))) return json({ error: "Photo not found." }, 404);
    const object = await images.get(key);
    if (!object) return json({ error: "Photo not found." }, 404);
    const extension = key.split(".").pop() as keyof typeof contentTypes;
    return new Response(await object.arrayBuffer(), {
      headers: {
        "content-type": object.httpMetadata?.contentType ?? contentTypes[extension],
        "cache-control": "no-store, private",
        "x-content-type-options": "nosniff",
      },
    });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_PHOTO_BYTES + 64 * 1024) return json({ error: "That photo is too large (5 MB max)." }, 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Upload a photo file." }, 400);
  }
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return json({ error: "Upload a photo file." }, 400);
  if (file.size > MAX_PHOTO_BYTES) return json({ error: "That photo is too large (5 MB max)." }, 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) return json({ error: "Use a JPG, PNG or WebP photo." }, 415);
  const extension = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";
  const key = `${crypto.randomUUID()}.${extension}`;
  await images.put(key, bytes, { httpMetadata: { contentType: type } });
  await contentDatabase()?.prepare("INSERT INTO content_media (key, uploaded_at, uploaded_by) VALUES (?, ?, ?)").bind(key, new Date().toISOString(), user.email).run();
  console.log(JSON.stringify({ msg: "content image upload", by: user.email, key, bytes: bytes.length }));
  return json({ src: `r2:${key}` }, 201);
}

export async function handlePublicContentImage(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (!keyPattern.test(key)) return json({ error: "Photo not found." }, 404);
  const images = bucket();
  if (!images || !contentDatabase()) return json({ error: "Photo not found." }, 404);
  // A draft-only key is never enough: the live version itself must reference this exact photo.
  if (!(await imageReferenced(key, false))) return json({ error: "Photo not found." }, 404);
  const object = await images.get(key);
  if (!object) return json({ error: "Photo not found." }, 404);
  const extension = key.split(".").pop() as keyof typeof contentTypes;
  return new Response(await object.arrayBuffer(), {
    headers: {
      "content-type": object.httpMetadata?.contentType ?? contentTypes[extension],
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
