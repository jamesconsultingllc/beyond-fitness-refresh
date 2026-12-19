import { z } from "zod";
import { siteOrigins } from "@bpf/shared/site";
import { requireAdmin } from "./admin-auth.server";
import {
  ContentConfigurationError,
  StaleEditError,
  createContentPage,
  getEditorPage,
  getVersionContent,
  listContentPages,
  publishContentDraft,
  resolveAdminPath,
  restoreContentVersion,
  saveContentDraft,
} from "@bpf/content/content-store.server";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store, private" },
  });

function message(error: unknown) {
  if (error instanceof z.ZodError)
    return error.issues[0]?.message ?? "Check the page fields and try again.";
  return error instanceof Error ? error.message : "The content change could not be completed.";
}

export async function handleAdminContent(
  request: Request,
  deps: { auth?: typeof requireAdmin } = {},
): Promise<Response> {
  const user = await (deps.auth ?? requireAdmin)(request);
  if (user instanceof Response) return user;
  const url = new URL(request.url);
  try {
    if (request.method === "GET") {
      const path = url.searchParams.get("path");
      if (path !== null) {
        const page = await resolveAdminPath(path);
        return json({ user: user.email, page });
      }
      const id = url.searchParams.get("id");
      if (!id) return json(await listContentPages(user.email));
      const versionParam = url.searchParams.get("version");
      if (versionParam) {
        const payload = await getEditorPage(id, user.email);
        if (!payload) return json({ error: "Page not found." }, 404);
        const content = await getVersionContent(id, Number(versionParam), payload.page.existing);
        return content ? json({ content }) : json({ error: "Version not found." }, 404);
      }
      const payload = await getEditorPage(id, user.email);
      return payload ? json(payload) : json({ error: "Page not found." }, 404);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const declared = Number(request.headers.get("content-length") ?? "0");
    if (declared > 3 * 1024 * 1024) return json({ error: "This page is too large to save." }, 413);
    const input = (await request.json()) as {
      action?: string;
      id?: string;
      content?: unknown;
      expectedRevision?: number;
      version?: number;
    };
    const id = typeof input.id === "string" ? input.id : "";
    const revision = input.expectedRevision;
    if (input.action === "create")
      return json(await createContentPage(input.content, user.email), 201);
    if (!id) return json({ error: "Choose a page." }, 400);
    if (input.action === "save") {
      if (!Number.isInteger(revision))
        return json({ error: "Reload the page before saving." }, 400);
      const payload = await saveContentDraft(id, input.content, Number(revision));
      return payload ? json(payload) : json({ error: "Page not found." }, 404);
    }
    if (input.action === "restore") {
      if (!Number.isInteger(revision) || !Number.isInteger(input.version))
        return json({ error: "Choose a valid version." }, 400);
      const payload = await restoreContentVersion(id, Number(input.version), Number(revision));
      return payload ? json(payload) : json({ error: "Page not found." }, 404);
    }
    if (input.action === "publish") {
      if (!Number.isInteger(revision))
        return json({ error: "Save the draft before publishing." }, 400);
      const result = await publishContentDraft(id, Number(revision), user.email);
      return result ? json(result) : json({ error: "Page not found." }, 404);
    }
    if (input.action === "verify") {
      const version = Number(input.version);
      const payload = await getEditorPage(id, user.email);
      if (!payload || !payload.versions.some((item) => item.version === version)) {
        return json({ error: "Published version not found." }, 404);
      }
      const publicUrl = new URL(siteOrigins.public);
      publicUrl.pathname = payload.page.slug;
      publicUrl.searchParams.set("content-check", `${id}-${version}-${Date.now()}`);
      const response = await fetch(publicUrl, {
        headers: { "cache-control": "no-store", accept: "text/html" },
        redirect: "manual",
      });
      const confirmed =
        response.ok && response.headers.get("x-content-version") === String(version);
      return json({ confirmed, publicUrl: payload.page.slug });
    }
    return json({ error: "Unknown content action." }, 400);
  } catch (error) {
    if (error instanceof StaleEditError) return json({ error: message(error) }, 409);
    if (error instanceof ContentConfigurationError) return json({ error: message(error) }, 503);
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return json({ error: message(error) }, 400);
    console.error("admin content request failed", error);
    return json({ error: message(error) }, 500);
  }
}
