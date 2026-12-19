import { resolveAdminPath } from "@bpf/content/content-store.server";
import { siteOrigins } from "@bpf/shared/site";
import { requireAdmin } from "./admin-auth.server";

// Only the paired storefront may read an edit link, never an identity or draft.
export async function adminStatus(
  request: Request,
  auth = requireAdmin,
  resolve = resolveAdminPath,
) {
  if (request.headers.get("origin") !== siteOrigins.public) {
    return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
  }
  const user = await auth(request);
  if (user instanceof Response) return user;
  const page = await resolve(new URL(request.url).searchParams.get("path") ?? "/");
  return Response.json(
    { page: page ? { id: page.id } : null },
    {
      headers: {
        "access-control-allow-origin": siteOrigins.public,
        "access-control-allow-credentials": "true",
        "cache-control": "no-store, private",
        vary: "Origin",
      },
    },
  );
}
